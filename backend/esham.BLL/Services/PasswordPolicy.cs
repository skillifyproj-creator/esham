namespace esham.BLL.Services;

// One password rule for sign-up, reset, change and admin-created accounts.
// Existing passwords keep working; the rule applies whenever a password is set.
public static class PasswordPolicy
{
    public const int MinimumLength = 8;
    public const int MaximumLength = 256;
    public const string Description = "Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number and a symbol.";

    public static bool IsStrong(string? password) =>
        password is { Length: >= MinimumLength and <= MaximumLength }
        && password.Any(char.IsUpper)
        && password.Any(char.IsLower)
        && password.Any(char.IsDigit)
        && password.Any(c => !char.IsLetterOrDigit(c) && !char.IsWhiteSpace(c));
}
