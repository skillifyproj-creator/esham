using System.Security.Claims;

namespace esham.BLL.Interfaces;

public interface IAccountService
{
    Task<AccountResult> RegisterAsync(RegisterAccountCommand command);

    Task<AccountResult> LoginAsync(LoginAccountCommand command);

    Task SignOutAsync();

    // Confirms the email with the 6-digit code sent at sign-up and signs the account in.
    Task<AccountResult> VerifyEmailAsync(string? email, string? code);

    // Sends a fresh code to an unconfirmed account; always succeeds so it never reveals accounts.
    Task ResendVerificationAsync(string? email);

    Task<AccountResult> UpdateCurrentRoleAsync(ClaimsPrincipal principal, string? role);

    Task<AccountResult> GetCurrentSessionAsync(ClaimsPrincipal principal);

    Task<AccountResult> UpdateCurrentProfileAsync(
        ClaimsPrincipal principal,
        UpdateProfileCommand command);
}
