using esham.BLL.Services;
using esham.DAL.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Xunit;

namespace esham.Tests;

// The hosted opt-in must stay fail-closed without an explicit, matching database name.
public class HostedMutationTargetTests
{
    private static AppDbContext InMemory() => new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    private static AppDbContext Sql(string catalog) => new(new DbContextOptionsBuilder<AppDbContext>()
        .UseSqlServer($"Server=hosted.example.invalid;Database={catalog};User ID=x;Password=y;Connect Timeout=1").Options);

    [Fact]
    public async Task Missing_or_empty_approval_never_matches()
    {
        using var db = Sql("db75401");
        Assert.False(await HostedMutationTarget.MatchesAsync(db, null));
        Assert.False(await HostedMutationTarget.MatchesAsync(db, ""));
        Assert.False(await HostedMutationTarget.MatchesAsync(db, "   "));
    }

    [Fact]
    public async Task Approval_for_a_different_catalog_does_not_match_without_connecting()
    {
        using var db = Sql("db75401");
        Assert.False(await HostedMutationTarget.MatchesAsync(db, "other_database"));
    }

    [Fact]
    public async Task Non_sql_server_providers_never_match()
    {
        using var db = InMemory();
        Assert.False(await HostedMutationTarget.MatchesAsync(db, "db75401"));
    }

    [Fact]
    public async Task Gates_remain_closed_when_only_the_flag_is_enabled()
    {
        using var db = Sql("db75401");
        Assert.False(await new EnrollmentPurchaseGate(db, Options.Create(new EnrollmentPurchaseOptions { Enabled = true })).IsEnabledAsync());
        Assert.False(await new LearningProgressWriteGate(db, Options.Create(new LearningProgressOptions { Enabled = true })).IsEnabledAsync());
        Assert.False(await new SubmissionMutationGate(db, Options.Create(new SubmissionMutationOptions { Enabled = true })).IsEnabledAsync());
        Assert.False(await new CompletionMutationGate(db, Options.Create(new CourseCompletionOptions { Enabled = true })).IsEnabledAsync());
        Assert.False(await new Phase5MutationGate(db, Options.Create(new Phase5Options { ReviewsEnabled = true })).IsEnabledAsync(Phase5Capability.Reviews));
    }

    [Fact]
    public async Task Gates_remain_closed_when_approval_is_set_but_flag_is_off()
    {
        using var db = Sql("db75401");
        Assert.False(await new EnrollmentPurchaseGate(db, Options.Create(new EnrollmentPurchaseOptions { ApprovedHostedDatabase = "db75401" })).IsEnabledAsync());
        Assert.False(await new LearningProgressWriteGate(db, Options.Create(new LearningProgressOptions { ApprovedHostedDatabase = "db75401" })).IsEnabledAsync());
        Assert.False(await new CompletionMutationGate(db, Options.Create(new CourseCompletionOptions { ApprovedHostedDatabase = "db75401" })).IsEnabledAsync());
        Assert.False(await new Phase5MutationGate(db, Options.Create(new Phase5Options { ApprovedHostedDatabase = "db75401" })).IsEnabledAsync(Phase5Capability.Reviews));
    }
}
