using esham.PL.Hosting;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace esham.Tests;

// Behind the website proxy, URLs the API builds must use the public site address and /backend prefix.
public sealed class PublicHostingTests
{
    private static async Task<(string Scheme, string Host, string PathBase, string? Ip)> Run(string? publicOrigin, Action<HttpContext>? arrange = null, bool production = false)
    {
        // Isolated content root: do not load the API's real appsettings.*.json from the test output folder.
        // Unconfigured hosting is only allowed in Development (production requires the public origin).
        var root = Directory.CreateTempSubdirectory("esham-hosting-test").FullName;
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            ContentRootPath = root,
            EnvironmentName = production ? "Production" : "Development",
        });
        if (publicOrigin != null) builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Frontend:PublicOrigin"] = publicOrigin,
            ["Hosting:ProxyPathBase"] = "/backend"
        });
        await using var app = builder.Build();
        app.UsePublicHosting();
        (string, string, string, string?) seen = default;
        app.Run(c => { seen = (c.Request.Scheme, c.Request.Host.Value!, c.Request.PathBase.Value ?? "", c.Connection.RemoteIpAddress?.ToString()); return Task.CompletedTask; });
        var context = new DefaultHttpContext();
        context.Request.Scheme = "http"; context.Request.Host = new HostString("esham-api.runasp.net"); context.Request.Path = "/signin-google";
        arrange?.Invoke(context);
        await ((IApplicationBuilder)app).Build()(context);
        return seen;
    }

    [Fact]
    public async Task Frontend_public_origin_sets_https_site_host_and_backend_prefix()
    {
        var r = await Run("https://esham.netlify.app", production: true);
        Assert.Equal(("https", "esham.netlify.app", "/backend"), (r.Scheme, r.Host, r.PathBase));
    }

    [Fact]
    public async Task Client_ip_comes_from_proxy_headers_for_rate_limits()
    {
        var r = await Run("https://esham.netlify.app", c => c.Request.Headers["X-Forwarded-For"] = "203.0.113.7, 10.0.0.1", production: true);
        Assert.Equal("203.0.113.7", r.Ip);
        r = await Run("https://esham.netlify.app", c => { c.Request.Headers["X-Nf-Client-Connection-Ip"] = "198.51.100.4"; c.Request.Headers["X-Forwarded-For"] = "1.1.1.1"; }, production: true);
        Assert.Equal("198.51.100.4", r.Ip);
    }

    [Fact]
    public async Task Without_configuration_requests_are_unchanged()
    {
        var r = await Run(null);
        Assert.Equal(("http", "esham-api.runasp.net", ""), (r.Scheme, r.Host, r.PathBase));
    }

    [Theory]
    [InlineData("http://esham.netlify.app")]
    [InlineData("https://esham.netlify.app/backend")]
    [InlineData("https://esham.netlify.app?x=1")]
    [InlineData("not a url")]
    public async Task Insecure_or_malformed_public_base_url_is_rejected(string value) =>
        await Assert.ThrowsAsync<InvalidOperationException>(() => Run(value, production: true));
}
