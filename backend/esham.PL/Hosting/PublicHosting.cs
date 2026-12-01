using System.Net;
using Microsoft.AspNetCore.DataProtection;

namespace esham.PL.Hosting;

// Production hosting behind the website's reverse proxy (Netlify forwards <site>/backend/* to this API).
// Frontend:PublicOrigin is the single configured public domain; Hosting:ProxyPathBase is only its path prefix.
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
        var configuredOrigin = app.Configuration["Frontend:PublicOrigin"];
        var configuredPathBase = app.Configuration["Hosting:ProxyPathBase"];
        if (string.IsNullOrWhiteSpace(configuredOrigin) || string.IsNullOrWhiteSpace(configuredPathBase))
        {
            if (!app.Environment.IsDevelopment())
                throw new InvalidOperationException("Frontend:PublicOrigin and Hosting:ProxyPathBase must be configured outside Development.");
            return;
        }

        if (!Uri.TryCreate(configuredOrigin, UriKind.Absolute, out var publicOrigin)
            || (publicOrigin.Scheme != Uri.UriSchemeHttp && publicOrigin.Scheme != Uri.UriSchemeHttps)
            || (publicOrigin.Scheme != Uri.UriSchemeHttps && !app.Environment.IsDevelopment())
            || !string.IsNullOrEmpty(publicOrigin.UserInfo)
            || publicOrigin.AbsolutePath != "/"
            || !string.IsNullOrEmpty(publicOrigin.Query)
            || !string.IsNullOrEmpty(publicOrigin.Fragment))
            throw new InvalidOperationException("Frontend:PublicOrigin must be an origin URL (HTTPS outside Development).");

        var normalizedPathBase = configuredPathBase.TrimEnd('/');
        if (!normalizedPathBase.StartsWith('/') || normalizedPathBase.Contains('?') || normalizedPathBase.Contains('#'))
            throw new InvalidOperationException("Hosting:ProxyPathBase must be an absolute path without query or fragment.");

        var host = new HostString(publicOrigin.IsDefaultPort ? publicOrigin.Host : $"{publicOrigin.Host}:{publicOrigin.Port}");
        var pathBase = new PathString(normalizedPathBase);
        app.Use((context, next) =>
        {
            context.Request.Scheme = publicOrigin.Scheme;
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
