using esham.BLL.DTOs;
using esham.BLL.Services;
using esham.DAL.Data;
using esham.DAL.Entities;
using esham.PL.Endpoints;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Xunit;
using static esham.Tests.AccountFinalizationTests;

namespace esham.Tests;

public sealed class EmailAndGoogleSignInTests
{
    private sealed class FakeSender(bool configured = true, bool fail = false) : IRecoveryEmailSender
    {
        public List<(string Email, string? Name, string Token)> Sent { get; } = [];
        public bool Configured => configured;
        public Task SendPasswordResetAsync(string email, string? name, string token, CancellationToken ct = default)
        {
            if (fail) throw new System.Net.Mail.SmtpException("offline");
            Sent.Add((email, name, token)); return Task.CompletedTask;
        }
    }

    private static AccountSecurityService Security(IServiceProvider s, IRecoveryEmailSender sender, bool capture = false)
    {
        var db = s.GetRequiredService<AppDbContext>();
        return new(db, s.GetRequiredService<UserManager<ApplicationUser>>(), s.GetRequiredService<SignInManager<ApplicationUser>>(),
            Phase5Tests.Gate(db), s.GetRequiredService<IDataProtectionProvider>(),
            Options.Create(new Phase5Options { PrivateRecoveryCaptureEnabled = capture }), new PrivateRecoveryCapture(), sender);
    }

    [Fact]
    public async Task Configured_email_sends_a_usable_reset_token_without_capture()
    {
        using var p = Services(); using var scope = p.CreateScope(); var s = scope.ServiceProvider;
        var id = await Seed(s); var user = (await s.GetRequiredService<UserManager<ApplicationUser>>().FindByIdAsync(id))!;
        var sender = new FakeSender(); var svc = Security(s, sender);
        Assert.True(svc.EmailDelivery);
        Assert.Equal(ServiceFailure.None, (await svc.ForgotAsync(new(user.Email))).Failure);
        var sent = Assert.Single(sender.Sent); Assert.Equal(user.Email, sent.Email);
        Assert.Equal(ServiceFailure.None, (await svc.ResetAsync(new(sent.Token, "EmailReset789!"))).Failure);
        Assert.True(await s.GetRequiredService<UserManager<ApplicationUser>>().CheckPasswordAsync(
            (await s.GetRequiredService<UserManager<ApplicationUser>>().FindByIdAsync(id))!, "EmailReset789!"));
    }

    [Fact]
    public async Task Unknown_email_sends_nothing_and_does_not_reveal_accounts()
    {
        using var p = Services(); using var scope = p.CreateScope(); var s = scope.ServiceProvider;
        var sender = new FakeSender(); var svc = Security(s, sender);
        Assert.True((await svc.ForgotAsync(new("missing@example.test"))).Value);
        Assert.Empty(sender.Sent);
    }

    [Fact]
    public async Task Smtp_failure_or_missing_configuration_reports_delivery_unavailable()
    {
        using var p = Services(); using var scope = p.CreateScope(); var s = scope.ServiceProvider;
        var id = await Seed(s); var email = (await s.GetRequiredService<UserManager<ApplicationUser>>().FindByIdAsync(id))!.Email;
        Assert.Equal("recovery_delivery_unavailable", (await Security(s, new FakeSender(fail: true)).ForgotAsync(new(email))).Code);
        Assert.Equal("recovery_delivery_unavailable", (await Security(s, new FakeSender(configured: false)).ForgotAsync(new(email))).Code);
    }

    [Fact]
    public void Reset_link_and_message_escape_token_and_name()
    {
        var link = SmtpRecoveryEmailSender.ResetLink("http://localhost:5174/", "a+b/c=");
        Assert.Equal("http://localhost:5174/reset-password?token=a%2Bb%2Fc%3D", link);
        var (_, html, text) = SmtpRecoveryEmailSender.Compose("<script>", link);
        Assert.DoesNotContain("<script>", html); Assert.Contains("&lt;script&gt;", html); Assert.Contains(link, text);
        Assert.False(new SmtpRecoveryEmailSender(Options.Create(new EmailOptions { SmtpHost = "smtp.example.test" })).Configured);
        Assert.True(new SmtpRecoveryEmailSender(Options.Create(new EmailOptions { SmtpHost = "smtp.example.test", FromAddress = "no-reply@example.test", FrontendBaseUrl = "http://localhost:5174" })).Configured);
    }

    [Theory]
    [InlineData("http://localhost:5174/auth/google/complete", "http://localhost:5174/auth/google/complete")]
    [InlineData("http://evil.example/auth/google/complete", null)]
    [InlineData("http://localhost:5174/learner", null)]
    [InlineData("http://localhost:5174/auth/google/complete?next=x", null)]
    [InlineData("http://user@localhost:5174/auth/google/complete", null)]
    [InlineData("javascript:alert(1)", null)]
    [InlineData(null, null)]
    public void Google_return_target_is_limited_to_allowed_frontend_origins(string? returnTo, string? expected)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Frontend:PublicOrigin"] = "http://localhost:5174" }).Build();
        Assert.Equal(expected, GoogleAuthEndpoints.ValidReturnTo(returnTo, configuration));
    }

    [Theory]
    [InlineData(null, "access_denied", "denied")]
    [InlineData("Access was denied by the resource owner or by the remote server.", null, "google")]
    [InlineData("Correlation failed.", null, "expired")]
    [InlineData("The oauth state was missing or invalid.", null, "expired")]
    [InlineData("OAuth token endpoint failure", null, "google")]
    public void Google_callback_failures_map_to_short_user_facing_codes(string? failure, string? providerError, string expected) =>
        Assert.Equal(expected, GoogleAuthEndpoints.RemoteFailureCode(failure, providerError));

    [Fact]
    public void Failed_callback_falls_back_to_the_configured_website_completion_page()
    {
        var configured = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Frontend:PublicOrigin"] = "https://esham.example/" }).Build();
        Assert.Equal("https://esham.example/auth/google/complete", GoogleAuthEndpoints.DefaultReturnTo(configured));
        Assert.Null(GoogleAuthEndpoints.DefaultReturnTo(new ConfigurationBuilder().Build()));
    }
}
