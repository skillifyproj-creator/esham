using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace esham.PL.Hosting;

public sealed class RequestLoggingMiddleware(
    RequestDelegate next,
    ILogger<RequestLoggingMiddleware> logger)
{
    private static readonly HashSet<string> SensitiveQueryKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        "code", "state", "token", "id_token", "access_token", "refresh_token",
        "client_secret", "secret", "password", "email", "authorization"
    };

    public async Task InvokeAsync(HttpContext context)
    {
        var path = context.Request.Path.Value ?? "/";
        var query = FormatQuery(context.Request.Query);
        var originalBody = context.Response.Body;
        var countedBody = new CountingWriteStream(originalBody);
        context.Response.Body = countedBody;

        try
        {
            await next(context);
        }
        finally
        {
            context.Response.Body = originalBody;
            var statusCode = context.Response.StatusCode;
            logger.LogInformation(
                "HTTP {Method} {Path}{Query} responded {StatusCode} with {ResponseBytes} body bytes",
                context.Request.Method,
                path,
                query,
                statusCode,
                countedBody.BytesWritten);

            if (statusCode == StatusCodes.Status400BadRequest && countedBody.BytesWritten == 0)
            {
                logger.LogWarning(
                    "HTTP 400 had an empty response body: {Method} {Path}{Query}",
                    context.Request.Method,
                    path,
                    query);
            }
        }
    }

    private static string FormatQuery(IQueryCollection query)
    {
        if (query.Count == 0) return string.Empty;

        var pairs = query.SelectMany(parameter => parameter.Value.Select(value =>
        {
            var safeValue = SensitiveQueryKeys.Contains(parameter.Key) ? "[REDACTED]" : value ?? string.Empty;
            return $"{Uri.EscapeDataString(parameter.Key)}={Uri.EscapeDataString(safeValue)}";
        }));

        return "?" + string.Join("&", pairs);
    }

    private sealed class CountingWriteStream(Stream inner) : Stream
    {
        public long BytesWritten { get; private set; }
        public override bool CanRead => inner.CanRead;
        public override bool CanSeek => inner.CanSeek;
        public override bool CanWrite => inner.CanWrite;
        public override long Length => inner.Length;
        public override long Position { get => inner.Position; set => inner.Position = value; }

        public override void Flush() => inner.Flush();
        public override Task FlushAsync(CancellationToken cancellationToken) => inner.FlushAsync(cancellationToken);
        public override int Read(byte[] buffer, int offset, int count) => inner.Read(buffer, offset, count);
        public override long Seek(long offset, SeekOrigin origin) => inner.Seek(offset, origin);
        public override void SetLength(long value) => inner.SetLength(value);

        public override void Write(byte[] buffer, int offset, int count)
        {
            inner.Write(buffer, offset, count);
            BytesWritten += count;
        }

        public override void Write(ReadOnlySpan<byte> buffer)
        {
            inner.Write(buffer);
            BytesWritten += buffer.Length;
        }

        public override async Task WriteAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken)
        {
            await inner.WriteAsync(buffer, offset, count, cancellationToken);
            BytesWritten += count;
        }

        public override async ValueTask WriteAsync(ReadOnlyMemory<byte> buffer, CancellationToken cancellationToken = default)
        {
            await inner.WriteAsync(buffer, cancellationToken);
            BytesWritten += buffer.Length;
        }

        protected override void Dispose(bool disposing)
        {
            // The response stream is owned by ASP.NET Core; leave it open.
        }

        public override ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }
}
