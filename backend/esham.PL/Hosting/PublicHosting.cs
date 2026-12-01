using System.Net;
using Microsoft.AspNetCore.DataProtection;

namespace esham.PL.Hosting;

// Production hosting behind the website's reverse proxy (Netlify forwards <site>/backend/* to this API).
// Configure "Hosting:PublicBaseUrl" (for example https://esham.netlify.app/backend) so absolute URLs the
// API builds — such as the Google OAuth redirect_uri — use the public website address, not the API host.
public static class PublicHosting
{
    public static void AddPublicHosting(this WebApplicationBuilder builder)
    {
        // Persist Data Protection keys so sign-in cookies and password-reset links survive restarts.
        var keys = builder.Configuration["DataProtection:KeysPath"];
        if (string.IsNullOrWhiteSpace(keys) && !builder.Environment.IsDevelopment())
            keys = "App_Data/keys";
        if (!string.IsNullOrWhiteSpace(keys))
            builder.Services.AddDataProtection()
                .SetApplicationName("esham")
                .PersistKeysToFileSystem(new DirectoryInfo(Resolve(builder.Environment, keys)));
    }

    // Relative paths (e.g. App_Data/media) are resolved against the application folder.
    public static string Resolve(IWebHostEnvironment environment, string path) =>
        Path.IsPathRooted(path) ? path : Path.GetFullPath(Path.Combine(environment.ContentRootPath, path));

    public static void UsePublicHosting(this WebApplication app)
    {
        var configured = app.Configuration["Hosting:PublicBaseUrl"];
        if (string.IsNullOrWhiteSpace(configured)) return;
        if (!Uri.TryCreate(configured.TrimEnd('/'), UriKind.Absolute, out var publicBase) || publicBase.Scheme != Uri.UriSchemeHttps
            || !string.IsNullOrEmpty(publicBase.Query) || !string.IsNullOrEmpty(publicBase.Fragment))
            throw new InvalidOperationException("Hosting:PublicBaseUrl must be an absolute https URL without query or fragment.");
        var host = new HostString(publicBase.IsDefaultPort ? publicBase.Host : $"{publicBase.Host}:{publicBase.Port}");
        var pathBase = new PathString(publicBase.AbsolutePath == "/" ? "" : publicBase.AbsolutePath.TrimEnd('/'));
        app.Use((context, next) =>
        {
            context.Request.Scheme = Uri.UriSchemeHttps;
            context.Request.Host = host;
            context.Request.PathBase = pathBase;
            // Requests arrive through the proxy; use the original client for per-IP rate limits.
            var forwarded = context.Request.Headers["X-Nf-Client-Connection-Ip"].ToString();
            if (string.IsNullOrEmpty(forwarded))
                forwarded = context.Request.Headers["X-Forwarded-For"].ToString().Split(',')[0].Trim();
            if (IPAddress.TryParse(forwarded, out var client)) context.Connection.RemoteIpAddress = client;
            return next(context);
        });
    }
}
