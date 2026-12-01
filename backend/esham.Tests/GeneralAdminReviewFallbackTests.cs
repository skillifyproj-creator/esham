using esham.BLL.DTOs;
using esham.BLL.Services;
using Microsoft.EntityFrameworkCore;
using Xunit;
namespace esham.Tests;

// Assigned CategoryAdmin decides; GeneralAdmin may decide only when the category has no active CategoryAdmin.
public sealed class GeneralAdminReviewFallbackTests
{
    private static readonly CourseActor Owner = new("owner", true, false), Admin = new("general", false, true);

    private static async Task<(esham.DAL.Data.AppDbContext Db, Guid CourseId, Guid VersionId, Guid CategoryId, CourseReviewService Service)> Submitted(bool keepCategoryAdmin)
    {
        var db = CourseReviewWorkflowTests.Context();
        var d = await CourseReviewWorkflowTests.Seed(db);
        await CurriculumIdentityFixture.EnsureRole(db, "general", "GeneralAdmin");
        if (!keepCategoryAdmin) { db.CategoryAdminAssignments.RemoveRange(db.CategoryAdminAssignments.Where(x => x.CategoryId == d.CategoryId)); await db.SaveChangesAsync(); }
        var service = new CourseReviewService(db, new CourseReviewWorkflowTests.Store());
        Assert.Equal(ServiceFailure.None, (await service.SubmitAsync(d.CourseId, Owner, new(d.VersionId))).Failure);
        return (db, d.CourseId, d.VersionId, d.CategoryId, service);
    }

    [Fact]
    public async Task General_admin_cannot_decide_when_the_category_has_an_assigned_category_admin()
    {
        var t = await Submitted(keepCategoryAdmin: true); await using var db = t.Db;
        Assert.False((await t.Service.GetAsync(t.CourseId, t.VersionId, Admin)).Value!.CanReview);
        Assert.Equal(ServiceFailure.Forbidden, (await t.Service.DecideAsync(t.CourseId, t.VersionId, Admin, new("approved", null))).Failure);
        Assert.Equal("pending", (await db.CourseVersions.SingleAsync(x => x.Id == t.VersionId)).ReviewStatus);
    }

    [Fact]
    public async Task General_admin_decides_when_no_category_admin_is_assigned()
    {
        var t = await Submitted(keepCategoryAdmin: false); await using var db = t.Db;
        Assert.True((await t.Service.GetAsync(t.CourseId, t.VersionId, Admin)).Value!.CanReview);
        Assert.Equal(ServiceFailure.None, (await t.Service.DecideAsync(t.CourseId, t.VersionId, Admin, new("approved", null))).Failure);
        Assert.Equal(t.VersionId, (await db.Courses.SingleAsync(x => x.Id == t.CourseId)).PublishedVersionId);
    }

    [Fact]
    public async Task Inactive_assignments_count_as_unassigned_and_owners_never_decide_their_own_course()
    {
        var t = await Submitted(keepCategoryAdmin: true); await using var db = t.Db;
        foreach (var a in db.CategoryAdminAssignments.Where(x => x.CategoryId == t.CategoryId)) a.IsActive = false;
        await db.SaveChangesAsync();
        var ownerAdmin = new CourseActor("owner", true, true);
        await CurriculumIdentityFixture.EnsureRole(db, "owner", "GeneralAdmin");
        Assert.Equal(ServiceFailure.Forbidden, (await t.Service.DecideAsync(t.CourseId, t.VersionId, ownerAdmin, new("approved", null))).Failure);
        Assert.Equal(ServiceFailure.None, (await t.Service.DecideAsync(t.CourseId, t.VersionId, Admin, new("changes_requested", "Add more examples"))).Failure);
    }
}
