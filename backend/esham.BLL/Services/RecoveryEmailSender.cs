using System.Net;
using System.Net.Mail;
using Microsoft.Extensions.Options;
namespace esham.BLL.Services;

// SMTP settings for account emails (section "Email"). Any SMTP provider works:
// Gmail (app password), SendGrid, Brevo, Mailgun, Outlook, etc. Secrets belong in User Secrets.
public sealed class EmailOptions
{
    public string? SmtpHost { get; set; }
    public int SmtpPort { get; set; } = 587;
    public bool EnableSsl { get; set; } = true;
    public string? Username { get; set; }
    public string? Password { get; set; }
    public string? FromAddress { get; set; }
    public string FromName { get; set; } = "إسهام | Esham";
    // Populated from the single Frontend:PublicOrigin setting.
    public string? FrontendBaseUrl { get; set; }
}

public interface IRecoveryEmailSender
{
    bool Configured { get; }
    Task SendPasswordResetAsync(string email, string? name, string token, CancellationToken ct = default);
    Task SendVerificationCodeAsync(string email, string? name, string code, CancellationToken ct = default) =>
        throw new NotSupportedException("Verification email is not supported by this sender.");
}

public sealed class SmtpRecoveryEmailSender(IOptions<EmailOptions> options) : IRecoveryEmailSender
{
    private EmailOptions O => options.Value;

    public bool Configured => !string.IsNullOrWhiteSpace(O.SmtpHost) && !string.IsNullOrWhiteSpace(O.FromAddress)
        && Uri.TryCreate(O.FrontendBaseUrl, UriKind.Absolute, out var site) && site.Scheme is "http" or "https";

    public static string ResetLink(string frontendBaseUrl, string token) =>
        $"{frontendBaseUrl.TrimEnd('/')}/reset-password?token={Uri.EscapeDataString(token)}";

    public static (string Subject, string Html, string Text) Compose(string? name, string link)
    {
        var who = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(name) ? "" : " " + name.Trim());
        var safeLink = WebUtility.HtmlEncode(link);
        const string subject = "إعادة تعيين كلمة المرور | Reset your Esham password";
        var html = $"""
            <div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.8;color:#2c151a">
              <p>مرحبًا{who}،</p>
              <p>وصلنا طلب لإعادة تعيين كلمة المرور لحسابك في إسهام. اضغط على الزر لاختيار كلمة مرور جديدة. الرابط صالح لمدة 30 دقيقة.</p>
              <p><a href="{safeLink}" style="background:#6b2a3a;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">إعادة تعيين كلمة المرور</a></p>
              <p>إذا لم تطلب ذلك، تجاهل هذه الرسالة وستبقى كلمة مرورك كما هي.</p>
            </div>
            <hr>
            <div dir="ltr" style="font-family:Arial,sans-serif;line-height:1.6;color:#2c151a">
              <p>We received a request to reset your Esham password. <a href="{safeLink}">Choose a new password</a>. The link is valid for 30 minutes.</p>
              <p>If you didn't request this, you can ignore this email.</p>
            </div>
            """;
        var text = $"إعادة تعيين كلمة المرور (صالح 30 دقيقة):\n{link}\n\nReset your Esham password (valid 30 minutes):\n{link}\n";
        return (subject, html, text);
    }

    public static (string Subject, string Html, string Text) ComposeVerification(string? name, string code)
    {
        var who = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(name) ? "" : " " + name.Trim());
        var safeCode = WebUtility.HtmlEncode(code);
        const string subject = "رمز تأكيد البريد الإلكتروني | Your Esham verification code";
        var html = $"""
            <div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.8;color:#2c151a">
              <p>مرحبًا{who}،</p>
              <p>لتأكيد بريدك الإلكتروني وتفعيل حسابك في إسهام، أدخل الرمز التالي. الرمز صالح لمدة 10 دقائق تقريبًا.</p>
              <p style="font-size:28px;font-weight:bold;letter-spacing:8px;direction:ltr;text-align:center;background:#f6eef0;border-radius:8px;padding:12px">{safeCode}</p>
              <p>إذا لم تنشئ حسابًا في إسهام، تجاهل هذه الرسالة.</p>
            </div>
            <hr>
            <div dir="ltr" style="font-family:Arial,sans-serif;line-height:1.6;color:#2c151a">
              <p>Enter this code to confirm your email and activate your Esham account: <strong>{safeCode}</strong>. It is valid for about 10 minutes.</p>
              <p>If you didn't create an Esham account, you can ignore this email.</p>
            </div>
            """;
        var text = $"رمز تأكيد البريد الإلكتروني في إسهام: {code}\n(صالح لمدة 10 دقائق تقريبًا)\n\nYour Esham verification code: {code}\n";
        return (subject, html, text);
    }

    public Task SendPasswordResetAsync(string email, string? name, string token, CancellationToken ct = default)
    {
        if (!Configured) throw new InvalidOperationException("Email delivery is not configured.");
        var (subject, html, text) = Compose(name, ResetLink(O.FrontendBaseUrl!, token));
        return SendAsync(email, subject, html, text, ct);
    }

    public Task SendVerificationCodeAsync(string email, string? name, string code, CancellationToken ct = default)
    {
        if (!Configured) throw new InvalidOperationException("Email delivery is not configured.");
        var (subject, html, text) = ComposeVerification(name, code);
        return SendAsync(email, subject, html, text, ct);
    }

    private async Task SendAsync(string email, string subject, string html, string text, CancellationToken ct)
    {
        using var message = new MailMessage { From = new MailAddress(O.FromAddress!, O.FromName), Subject = subject, Body = text, IsBodyHtml = false };
        message.To.Add(new MailAddress(email));
        message.AlternateViews.Add(AlternateView.CreateAlternateViewFromString(html, System.Text.Encoding.UTF8, "text/html"));
        message.SubjectEncoding = message.BodyEncoding = System.Text.Encoding.UTF8;
        using var client = new SmtpClient(O.SmtpHost!, O.SmtpPort) { EnableSsl = O.EnableSsl, DeliveryMethod = SmtpDeliveryMethod.Network, Timeout = 20000 };
        if (!string.IsNullOrEmpty(O.Username)) client.Credentials = new NetworkCredential(O.Username, O.Password);
        await client.SendMailAsync(message, ct);
    }
}
