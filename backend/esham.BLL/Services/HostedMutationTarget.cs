using System.Data;
using esham.DAL.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
namespace esham.BLL.Services;

// Explicit opt-in that lets learner write features run on a named hosted database.
// Nothing is enabled unless the feature flag is on AND ApprovedHostedDatabase is configured
// AND it matches both the configured catalog and the database actually connected (DB_NAME()).
// Leaving ApprovedHostedDatabase empty keeps the original isolated-only behavior.
public static class HostedMutationTarget
{
    // A given connection string always reaches the same database, so a verified match is cached
    // for the process lifetime. This avoids an extra database round trip on every gate check.
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<(string Connection, string Approved), bool> verified = new();

    public static async Task<bool> MatchesAsync(AppDbContext db, string? approved, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(approved) || !db.Database.IsSqlServer()) return false;
        var connectionString = db.Database.GetConnectionString() ?? string.Empty;
        var target = new SqlConnectionStringBuilder(connectionString);
        if (!string.Equals(target.InitialCatalog, approved, StringComparison.OrdinalIgnoreCase)) return false;
        if (verified.ContainsKey((connectionString, approved))) return true;
        var matches = await QueryAsync(db, approved, ct);
        if (matches) verified.TryAdd((connectionString, approved), true);
        return matches;
    }

    private static async Task<bool> QueryAsync(AppDbContext db, string approved, CancellationToken ct)
    {
        var connection = db.Database.GetDbConnection();
        var opened = connection.State != ConnectionState.Open;
        try
        {
            if (opened) await db.Database.OpenConnectionAsync(ct);
            await using var command = connection.CreateCommand();
            command.Transaction = db.Database.CurrentTransaction?.GetDbTransaction();
            command.CommandText = "SELECT DB_NAME()";
            return string.Equals(await command.ExecuteScalarAsync(ct) as string, approved, StringComparison.OrdinalIgnoreCase);
        }
        finally { if (opened) await db.Database.CloseConnectionAsync(); }
    }
}
