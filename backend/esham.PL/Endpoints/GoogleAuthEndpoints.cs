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
            SignInManager<ApplicationUser> signIn, IConfiguration configuration) =>
        {
            var target = ValidReturnTo(returnTo, configuration);
            if (target is null) return Results.BadRequest();
            var schemes = await signIn.GetExternalAuthenticationSchemesAsync();
            if (!schemes.Any(x => x.Name == Provider)) return Results.Redirect(target + "?error=unavailable");
            // PathBase keeps the finish step on the API when it is served behind the website proxy (/backend).
            var finish = context.Request.PathBase + "/auth/google/finish?returnTo=" + Uri.EscapeDataString(target);
            var properties = signIn.ConfigureExternalAuthenticationProperties(Provider, finish);
            return Results.Challenge(properties, [Provider]);
        }).AllowAnonymous().RequireRateLimiting("authentication").WithName("StartGoogleSignIn");

        endpoints.MapGet("/auth/google/finish", async (string? returnTo, HttpContext context,
            SignInManager<ApplicationUser> signIn, UserManager<ApplicationUser> users,
            IConfiguration configuration, ILoggerFactory logs) =>
        {
            var target = ValidReturnTo(returnTo, configuration);
            if (target is null) return Results.BadRequest();
            var log = logs.CreateLogger("GoogleSignIn");
            var outcome = await CompleteAsync(context, signIn, users, log);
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
        if (info is null || info.LoginProvider != Provider) return "denied";

        var existing = await signIn.ExternalLoginSignInAsync(info.LoginProvider, info.ProviderKey, isPersistent: false, bypassTwoFactor: true);
        if (existing.Succeeded) return null;
        if (existing.IsLockedOut || existing.IsNotAllowed) return "locked";

        var email = info.Principal.FindFirstValue(ClaimTypes.Email)?.Trim();
        var verified = string.Equals(info.Principal.FindFirstValue(EmailVerifiedClaim), "true", StringComparison.OrdinalIgnoreCase);
        if (string.IsNullOrWhiteSpace(email) || email.Length > 256 || !verified) return "email";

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
        else if (await users.IsLockedOutAsync(user)) return "locked";

        var linked = await users.AddLoginAsync(user, new UserLoginInfo(info.LoginProvider, info.ProviderKey, info.ProviderDisplayName));
        if (!linked.Succeeded && !linked.Errors.Any(x => x.Code == "LoginAlreadyAssociated"))
        {
            log.LogWarning("Google login link failed: {Codes}", string.Join(',', linked.Errors.Select(x => x.Code)));
            return "account";
        }
        if (!user.EmailConfirmed) { user.EmailConfirmed = true; await users.UpdateAsync(user); }
        await signIn.SignInAsync(user, isPersistent: false, authenticationMethod: Provider);
        return null;
    }

    // Only <allowed frontend origin>/auth/google/complete is accepted, preventing open redirects.
    public static string? ValidReturnTo(string? returnTo, IConfiguration configuration)
    {
        if (!Uri.TryCreate(returnTo, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https")
            || !string.IsNullOrEmpty(uri.UserInfo) || !string.IsNullOrEmpty(uri.Query) || !string.IsNullOrEmpty(uri.Fragment)
            || uri.AbsolutePath != "/auth/google/complete") return null;
        var origin = uri.GetLeftPart(UriPartial.Authority);
        var allowed = configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
        return allowed.Contains(origin, StringComparer.OrdinalIgnoreCase) ? origin + "/auth/google/complete" : null;
    }
}
