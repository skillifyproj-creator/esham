using System.Security.Claims;
using esham.DAL.Entities;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;

namespace esham.PL.Endpoints;

// Browser-redirect Google sign-in used by frontend/src/services/googleAuth.js:
//   GET /auth/google/start?returnTo=<site>/auth/google/complete  -> Google consent
//   Google -> /signin-google (handler) -> GET /auth/google/finish -> Identity cookie -> returnTo
// The frontend then reads the session from GET /auth/session. Identity never travels in the URL.
public static class GoogleAuthEndpoints
{
    public const string Provider = "Google";
    public const string EmailVerifiedClaim = "urn:google:email_verified";

    public static IEndpointRouteBuilder MapGoogleAuthEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/auth/google/start", async (string? returnTo, HttpContext context,
            SignInManager<ApplicationUser> signIn, IConfiguration configuration, ILoggerFactory logs) =>
        {
            var log = logs.CreateLogger("GoogleSignIn");
            var target = ValidReturnTo(returnTo, configuration);
            if (target is null)
            {
                var reason = ReturnToFailureReason(returnTo, configuration);
                log.LogWarning("Google sign-in start rejected: {Reason}", reason);
                return Results.Text(reason, statusCode: StatusCodes.Status400BadRequest);
            }
            var schemes = await signIn.GetExternalAuthenticationSchemesAsync();
            if (!schemes.Any(x => x.Name == Provider))
            {
                log.LogWarning("Google sign-in unavailable: provider is not configured");
                return Results.Redirect(target + "?error=unavailable");
            }
            // PathBase keeps the finish step on the API when it is served behind the website proxy (/backend).
            var finish = context.Request.PathBase + "/auth/google/finish?returnTo=" + Uri.EscapeDataString(target);
            var properties = signIn.ConfigureExternalAuthenticationProperties(Provider, finish);
            // Kept in the protected state so a failed callback can still return the user to the website.
            properties.Items["returnTo"] = target;
            return Results.Challenge(properties, [Provider]);
        }).AllowAnonymous().RequireRateLimiting("authentication").WithName("StartGoogleSignIn");

        endpoints.MapGet("/auth/google/finish", async (string? returnTo, HttpContext context,
            SignInManager<ApplicationUser> signIn, UserManager<ApplicationUser> users,
            IConfiguration configuration, ILoggerFactory logs) =>
        {
            var target = ValidReturnTo(returnTo, configuration);
            var log = logs.CreateLogger("GoogleSignIn");
            if (target is null)
            {
                log.LogWarning("Google sign-in finish rejected: {Reason}", ReturnToFailureReason(returnTo, configuration) ?? "frontend origin is invalid");
                return Results.BadRequest();
            }
            string? outcome;
            try
            {
                outcome = await CompleteAsync(context, signIn, users, log);
            }
            catch
            {
                log.LogWarning("Google sign-in failed: account lookup or identity operation raised an error");
                outcome = "account";
            }
            // Always drop the temporary external cookie; only the Identity application cookie remains.
            await context.SignOutAsync(IdentityConstants.ExternalScheme);
            return Results.Redirect(outcome is null ? target : $"{target}?error={outcome}");
        }).AllowAnonymous().RequireRateLimiting("authentication").WithName("FinishGoogleSignIn");

        return endpoints;
    }

    // Returns null on success, otherwise a short error marker for the frontend.
    private static async Task<string?> CompleteAsync(HttpContext context, SignInManager<ApplicationUser> signIn,
        UserManager<ApplicationUser> users, ILogger log)
    {
        var info = await signIn.GetExternalLoginInfoAsync();
        if (info is null)
        {
            log.LogWarning("Google sign-in failed: external login information is missing; check callback and external cookie flow");
            return "denied";
        }
        if (info.LoginProvider != Provider)
        {
            log.LogWarning("Google sign-in failed: external login provider did not match");
            return "denied";
        }

        var existing = await signIn.ExternalLoginSignInAsync(info.LoginProvider, info.ProviderKey, isPersistent: false, bypassTwoFactor: true);
        if (existing.Succeeded) return null;
        if (existing.IsLockedOut || existing.IsNotAllowed)
        {
            log.LogWarning("Google sign-in failed: linked account is locked or not allowed");
            return "locked";
        }

        var email = info.Principal.FindFirstValue(ClaimTypes.Email)?.Trim();
        var verified = string.Equals(info.Principal.FindFirstValue(EmailVerifiedClaim), "true", StringComparison.OrdinalIgnoreCase);
        if (string.IsNullOrWhiteSpace(email) || email.Length > 256)
        {
            log.LogWarning("Google sign-in failed: email claim is missing or invalid");
            return "email";
        }
        if (!verified)
        {
            log.LogWarning("Google sign-in failed: provider did not confirm the email address");
            return "email";
        }

        var user = await users.FindByEmailAsync(email);
        if (user is null)
        {
            var name = info.Principal.FindFirstValue(ClaimTypes.Name)?.Trim();
            if (string.IsNullOrWhiteSpace(name) || name.Length < 2) name = email.Split('@')[0];
            if (name.Length > 80) name = name[..80];
            // Same shape as email registration: no roles, wallet or points until onboarding is finalized.
            user = new ApplicationUser { UserName = email, Email = email, EmailConfirmed = true, Name = name };
            var created = await users.CreateAsync(user);
            if (!created.Succeeded)
            {
                log.LogWarning("Google account creation failed: {Codes}", string.Join(',', created.Errors.Select(x => x.Code)));
                return "account";
            }
        }
        else if (await users.IsLockedOutAsync(user))
        {
            log.LogWarning("Google sign-in failed: matched account is locked");
            return "locked";
        }

        var linked = await users.AddLoginAsync(user, new UserLoginInfo(info.LoginProvider, info.ProviderKey, info.ProviderDisplayName));
        if (!linked.Succeeded && !linked.Errors.Any(x => x.Code == "LoginAlreadyAssociated"))
        {
            log.LogWarning("Google login link failed: {Codes}", string.Join(',', linked.Errors.Select(x => x.Code)));
            return "account";
        }
        if (!user.EmailConfirmed)
        {
            user.EmailConfirmed = true;
            var updated = await users.UpdateAsync(user);
            if (!updated.Succeeded)
            {
                log.LogWarning("Google account email confirmation update failed: {Codes}", string.Join(',', updated.Errors.Select(x => x.Code)));
                return "account";
            }
        }
        try
        {
            await signIn.SignInAsync(user, isPersistent: false, authenticationMethod: Provider);
        }
        catch
        {
            log.LogWarning("Google sign-in failed: application session cookie could not be issued");
            return "account";
        }
        return null;
    }

    // Short, non-sensitive error code for a failed Google callback (shown to the user by the website).
    public static string RemoteFailureCode(string? failure, string? providerError)
    {
        if (string.Equals(providerError, "access_denied", StringComparison.OrdinalIgnoreCase)
            || failure?.Contains("access_denied", StringComparison.OrdinalIgnoreCase) == true) return "denied";
        if (failure?.Contains("Correlation", StringComparison.OrdinalIgnoreCase) == true
            || failure?.Contains("state", StringComparison.OrdinalIgnoreCase) == true) return "expired";
        return "google";
    }

    // Website sign-in completion page for the configured frontend origin (used when the callback state is lost).
    public static string? DefaultReturnTo(IConfiguration configuration) =>
        GetFrontendOrigin(configuration) is string origin ? origin + "/auth/google/complete" : null;

    // Only the configured frontend origin is accepted, preventing open redirects.
    public static string? ValidReturnTo(string? returnTo, IConfiguration configuration)
    {
        if (ReturnToFailureReason(returnTo, configuration) is not null
            || GetFrontendOrigin(configuration) is not string origin) return null;
        return origin + "/auth/google/complete";
    }

    private static string? ReturnToFailureReason(string? returnTo, IConfiguration configuration)
    {
        if (!Uri.TryCreate(returnTo, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https"))
            return "returnTo must be an absolute HTTP or HTTPS URL";
        if (uri.AbsolutePath != "/auth/google/complete")
            return "returnTo must end with /auth/google/complete";
        if (!string.IsNullOrEmpty(uri.UserInfo) || !string.IsNullOrEmpty(uri.Query) || !string.IsNullOrEmpty(uri.Fragment))
            return "returnTo must not include credentials, a query, or a fragment";

        var configuredOrigin = GetFrontendOrigin(configuration);
        if (configuredOrigin is null) return "Frontend:PublicOrigin is not configured as a valid origin";

        var requestedOrigin = uri.GetLeftPart(UriPartial.Authority);
        return string.Equals(requestedOrigin, configuredOrigin, StringComparison.OrdinalIgnoreCase)
            ? null
            : "returnTo not allowed";
    }

    private static string? GetFrontendOrigin(IConfiguration configuration)
    {
        var configured = configuration["Frontend:PublicOrigin"];
        if (!Uri.TryCreate(configured, UriKind.Absolute, out var uri)
            || uri.Scheme is not ("http" or "https")
            || !string.IsNullOrEmpty(uri.UserInfo)
            || uri.AbsolutePath != "/"
            || !string.IsNullOrEmpty(uri.Query)
            || !string.IsNullOrEmpty(uri.Fragment)) return null;

        return uri.GetLeftPart(UriPartial.Authority);
    }
}
