using esham.BLL.Interfaces;
using esham.PL.DTOs;

namespace esham.PL.Endpoints;

public static class AccountEndpoints
{
    public static IEndpointRouteBuilder MapAccountEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/auth/register", async (
            RegisterAccountRequest request,
            IAccountService accountService) =>
        {
            var result = await accountService.RegisterAsync(
                new RegisterAccountCommand(request.Name, request.Email, request.Password));

            if (result.Failure != AccountFailure.None || result.Profile is null)
            {
                return ToError(result);
            }

            return Results.Created("/auth/session", new
            {
                profile = new { id = result.Profile.Id },
                verificationRequired = result.EmailVerificationRequired,
            });
        })
        .AllowAnonymous()
        .AddEndpointFilter<AdminMutationFilter>()
        .RequireRateLimiting("authentication")
        .WithName("RegisterAccount");

        endpoints.MapPost("/auth/login", async (
            LoginAccountRequest request,
            IAccountService accountService) =>
        {
            var result = await accountService.LoginAsync(
                new LoginAccountCommand(request.Email, request.Password));

            if (result.Failure != AccountFailure.None || result.Profile is null)
            {
                return ToError(result);
            }

            return Results.Ok(new AccountSessionResponse(ToResponse(result.Profile), result.OnboardingRequired));
        })
        .AllowAnonymous()
        .AddEndpointFilter<AdminMutationFilter>()
        .RequireRateLimiting("authentication")
        .WithName("LoginAccount");

        endpoints.MapPost("/auth/verify-email", async (
            VerifyEmailRequest request,
            IAccountService accountService) =>
        {
            var result = await accountService.VerifyEmailAsync(request.Email, request.Code);
            if (result.Failure != AccountFailure.None || result.Profile is null)
            {
                return ToError(result);
            }

            return Results.Ok(new AccountSessionResponse(ToResponse(result.Profile), result.OnboardingRequired));
        })
        .AllowAnonymous()
        .AddEndpointFilter<AdminMutationFilter>()
        .RequireRateLimiting("authentication")
        .WithName("VerifyAccountEmail");

        endpoints.MapPost("/auth/resend-verification", async (
            ResendVerificationRequest request,
            IAccountService accountService) =>
        {
            await accountService.ResendVerificationAsync(request.Email);
            return Results.Accepted();
        })
        .AllowAnonymous()
        .AddEndpointFilter<AdminMutationFilter>()
        .RequireRateLimiting("account-security")
        .WithName("ResendVerificationEmail");

        endpoints.MapPost("/auth/logout", async (IAccountService accountService) =>
        {
            await accountService.SignOutAsync();
            return Results.NoContent();
        })
        .AddEndpointFilter<AdminMutationFilter>()
        .RequireRateLimiting("authentication")
        .WithName("LogoutAccount");

        endpoints.MapGet("/auth/session", async (IAccountService accountService, HttpContext context, ILoggerFactory logs) =>
        {
            var result = await accountService.GetCurrentSessionAsync(context.User);
            if (result.Failure != AccountFailure.None || result.Profile is null)
            {
                logs.CreateLogger("AccountSession").LogWarning("Authenticated session lookup failed: user is unavailable or locked");
                return ToError(result);
            }

            return Results.Ok(new AccountSessionResponse(
                ToResponse(result.Profile),
                result.OnboardingRequired));
        })
        .RequireAuthorization()
        .AddEndpointFilter<FinancialResponseFilter>()
        .WithName("GetCurrentAccountSession");

        endpoints.MapPatch("/me", async (
            UpdateProfileRequest request,
            IAccountService accountService,
            HttpContext context) =>
        {
            var result = await accountService.UpdateCurrentProfileAsync(
                context.User,
                new UpdateProfileCommand(
                    request.Name,
                    request.NameEn,
                    request.Username,
                    request.Role,
                    request.Avatar,
                    request.Bio,
                    request.Interests,
                    request.TeachingAreas,
                    request.CustomSkills,
                    request.Goal)
                {
                    LearningCategoryIds = request.LearningCategoryIds,
                    TeachingCategoryIds = request.TeachingCategoryIds,
                });

            if (result.Failure != AccountFailure.None)
            {
                return ToError(result);
            }

            return Results.NoContent();
        })
        .RequireAuthorization()
        .AddEndpointFilter<AdminMutationFilter>().AddEndpointFilter<EnrollmentAccountFilter>()
        .WithName("UpdateCurrentProfile");

        endpoints.MapPatch("/me/role", async (UpdateRoleRequest request,
            IAccountService accountService, HttpContext context) =>
        {
            var result = await accountService.UpdateCurrentRoleAsync(context.User, request.Role);
            return result.Failure == AccountFailure.None ? Results.NoContent() : ToError(result);
        }).RequireAuthorization().AddEndpointFilter<AdminMutationFilter>().AddEndpointFilter<EnrollmentAccountFilter>().WithName("UpdateCurrentAccountRole");

        return endpoints;
    }

    private static AccountProfileResponse ToResponse(AccountProfile profile) => new(
        profile.Id,
        profile.Name,
        profile.NameEn,
        profile.Email,
        profile.Username,
        profile.Role,
        profile.Avatar,
        profile.Bio,
        profile.Interests,
        profile.TeachingAreas,
        profile.CustomSkills,
        profile.Goal)
    {
        LearningCategoryIds = profile.LearningCategoryIds,
        TeachingCategoryIds = profile.TeachingCategoryIds,
        Roles = profile.Roles,
    };

    private static IResult ToError(AccountResult result) => result.Failure switch
    {
        AccountFailure.Validation => Results.ValidationProblem(
            new Dictionary<string, string[]>
            {
                ["request"] = result.Errors?.ToArray() ?? ["The request is invalid."],
            }),
        AccountFailure.EmailAlreadyExists => Results.Problem(
            title: "An account with this email already exists.",
            statusCode: StatusCodes.Status409Conflict),
        AccountFailure.UsernameAlreadyExists => Results.Problem(
            title: "An account with this username already exists.",
            statusCode: StatusCodes.Status409Conflict),
        AccountFailure.InvalidCredentials => Results.Problem(
            title: "Email or password is incorrect.",
            statusCode: StatusCodes.Status401Unauthorized),
        AccountFailure.LockedOut => Results.Problem(
            title: "Too many sign-in attempts. Try again later.",
            statusCode: StatusCodes.Status429TooManyRequests),
        AccountFailure.OnboardingRequired => Results.Problem(
            title: "Account onboarding must be completed before signing in.",
            statusCode: StatusCodes.Status409Conflict),
        AccountFailure.EmailUnconfirmed => Results.Problem(
            title: "Confirm your email with the code we sent before signing in.",
            statusCode: StatusCodes.Status403Forbidden,
            extensions: new Dictionary<string, object?> { ["code"] = "email_unconfirmed" }),
        AccountFailure.InvalidVerificationCode => Results.Problem(
            title: "The verification code is incorrect or has expired.",
            statusCode: StatusCodes.Status400BadRequest,
            extensions: new Dictionary<string, object?> { ["code"] = "invalid_verification_code" }),
        AccountFailure.Conflict => Results.Problem(
            title: result.Errors?.FirstOrDefault() ?? "Account data conflicts with its initialization records. No changes were made.",
            statusCode: StatusCodes.Status409Conflict),
        AccountFailure.Unavailable => Results.Problem(
            title: "Required account roles have not been provisioned.",
            statusCode: StatusCodes.Status503ServiceUnavailable),
        _ => Results.Problem(
            title: "Authentication is required.",
            statusCode: StatusCodes.Status401Unauthorized),
    };
}
