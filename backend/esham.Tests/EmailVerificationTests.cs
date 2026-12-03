using esham.BLL.Interfaces;
using esham.BLL.Services;
using esham.DAL.Data;
using esham.DAL.Entities;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace esham.Tests;

public sealed class EmailVerificationTests
{
    // Credentials exist only in each isolated in-memory test database.
    private const string TestPassword = "VerifyFlow123!";

    private sealed class FakeSender(bool configured = true) : IRecoveryEmailSender
    {
        public List<(string Email, string Code)> Codes { get; } = [];
        public bool Configured => configured;
        public Task SendPasswordResetAsync(string email, string? name, string token, CancellationToken ct = default) => Task.CompletedTask;
        public Task SendVerificationCodeAsync(string email, string? name, string code, CancellationToken ct = default)
        {
            Codes.Add((email, code)); return Task.CompletedTask;
        }
    }

    private static (ServiceProvider Provider, FakeSender Sender) Services(bool configured = true)
    {
        var sender = new FakeSender(configured);
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddDataProtection();
        services.AddDbContext<AppDbContext>(options => options.UseInMemoryDatabase(Guid.NewGuid().ToString()));
        services.AddIdentity<ApplicationUser, IdentityRole>(options => options.User.RequireUniqueEmail = true)
            .AddEntityFrameworkStores<AppDbContext>().AddDefaultTokenProviders();
        services.ConfigureApplicationCookie(options => options.Cookie.Name = "Esham.Identity");
        services.AddSingleton<IRecoveryEmailSender>(sender);
        services.AddScoped<AccountService>();
        services.AddScoped<INotificationWriter, NotificationWriter>();
        return (services.BuildServiceProvider(), sender);
    }

    private static DefaultHttpContext Http(IServiceProvider services)
    {
        var http = new DefaultHttpContext { RequestServices = services };
        services.GetRequiredService<IHttpContextAccessor>().HttpContext = http;
        return http;
    }

    private static string Email() => $"{Guid.NewGuid():N}@example.test";

    [Fact]
    public async Task Sign_up_sends_a_code_and_signs_in_only_after_the_code_is_confirmed()
    {
        var (provider, sender) = Services(); using var _ = provider; using var scope = provider.CreateScope(); var s = scope.ServiceProvider;
        var account = s.GetRequiredService<AccountService>(); var email = Email();

        var http = Http(s);
        var registered = await account.RegisterAsync(new("New Learner", email, TestPassword));
        Assert.Equal(AccountFailure.None, registered.Failure);
        Assert.True(registered.EmailVerificationRequired);
        Assert.Equal(0, http.Response.Headers.SetCookie.Count);
        var sent = Assert.Single(sender.Codes);
        Assert.Equal(email, sent.Email);
        Assert.Matches("^[0-9]{6}$", sent.Code);

        Http(s);
        Assert.Equal(AccountFailure.EmailUnconfirmed, (await account.LoginAsync(new(email, TestPassword))).Failure);

        http = Http(s);
        var verified = await account.VerifyEmailAsync(email, sent.Code);
        Assert.Equal(AccountFailure.None, verified.Failure);
        Assert.True(verified.OnboardingRequired);
        Assert.True(http.Response.Headers.SetCookie.Count > 0);
        Assert.True((await s.GetRequiredService<UserManager<ApplicationUser>>().FindByEmailAsync(email))!.EmailConfirmed);

        Http(s);
        Assert.Equal(AccountFailure.None, (await account.LoginAsync(new(email, TestPassword))).Failure);
        Assert.Equal(AccountFailure.InvalidVerificationCode, (await account.VerifyEmailAsync(email, sent.Code)).Failure);
    }

    [Fact]
    public async Task Wrong_codes_are_rejected_and_lock_the_account_after_repeated_attempts()
    {
        var (provider, sender) = Services(); using var _ = provider; using var scope = provider.CreateScope(); var s = scope.ServiceProvider;
        var account = s.GetRequiredService<AccountService>(); var email = Email();
        Http(s);
        await account.RegisterAsync(new("New Learner", email, TestPassword));
        var code = Assert.Single(sender.Codes).Code;
        var wrong = code == "000000" ? "111111" : "000000";

        Assert.Equal(AccountFailure.InvalidVerificationCode, (await account.VerifyEmailAsync(email, "12ab56")).Failure);
        Assert.Equal(AccountFailure.InvalidVerificationCode, (await account.VerifyEmailAsync(email, wrong)).Failure);
        AccountResult last = new(null);
        for (var i = 0; i < 4; i++) last = await account.VerifyEmailAsync(email, wrong);
        Assert.Equal(AccountFailure.LockedOut, last.Failure);
        Assert.Equal(AccountFailure.LockedOut, (await account.VerifyEmailAsync(email, code)).Failure);
        Assert.False((await s.GetRequiredService<UserManager<ApplicationUser>>().FindByEmailAsync(email))!.EmailConfirmed);
    }

    [Fact]
    public async Task Resend_is_silent_for_unknown_or_confirmed_emails_and_rate_limited()
    {
        var (provider, sender) = Services(); using var _ = provider; using var scope = provider.CreateScope(); var s = scope.ServiceProvider;
        var account = s.GetRequiredService<AccountService>(); var email = Email();
        Http(s);
        await account.RegisterAsync(new("New Learner", email, TestPassword));
        Assert.Single(sender.Codes);

        await account.ResendVerificationAsync(email);
        Assert.Single(sender.Codes);
        await account.ResendVerificationAsync("missing@example.test");
        Assert.Single(sender.Codes);

        await account.VerifyEmailAsync(email, sender.Codes[0].Code);
        await account.ResendVerificationAsync(email);
        Assert.Single(sender.Codes);
    }

    [Fact]
    public async Task Without_email_delivery_sign_up_and_login_work_as_before()
    {
        var (provider, sender) = Services(configured: false); using var _ = provider; using var scope = provider.CreateScope(); var s = scope.ServiceProvider;
        var account = s.GetRequiredService<AccountService>(); var email = Email();
        var http = Http(s);
        var registered = await account.RegisterAsync(new("New Learner", email, TestPassword));
        Assert.Equal(AccountFailure.None, registered.Failure);
        Assert.False(registered.EmailVerificationRequired);
        Assert.True(http.Response.Headers.SetCookie.Count > 0);
        Http(s);
        Assert.Equal(AccountFailure.None, (await account.LoginAsync(new(email, TestPassword))).Failure);
        Assert.Empty(sender.Codes);
    }
}
