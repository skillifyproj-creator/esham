namespace esham.BLL.DTOs.Courses;
public sealed record VersionActionRequest(Guid ExpectedVersionId);
// FlaggedVideosConfirmed: the reviewer watched every AI-flagged video and found it acceptable.
public sealed record ReviewDecisionRequest(string Decision, string? Comment, bool FlaggedVideosConfirmed = false);
public sealed record AiVideoFinding(double Time, string Category, string? ReasonAr, string? ReasonEn);
// The instructor disputes an AI flag: the video stays, and a human reviewer decides before it can be published.
public sealed record VideoHumanReviewRequest(string? Model, List<AiVideoFinding>? Findings);
public sealed record FlaggedVideoResponse(Guid MediaAssetId, Guid? LessonId, string Model, DateTimeOffset RequestedAt, List<AiVideoFinding> Findings);
public sealed record ReviewDecisionResponse(Guid Id, string Decision, string? Comment, string ReviewerUserId, DateTimeOffset ReviewedAt);
public sealed record ReviewQueueItem(Guid CourseId, Guid CourseVersionId, int VersionNumber, Guid CategoryId,
    string? TitleAr, string? TitleEn, string CategoryNameAr, string CategoryNameEn, string OwnerName,
    string ReviewStatus, DateTimeOffset? SubmittedAt, Guid? PublishedVersionId);
public sealed record ReviewMediaResponse(Guid Id, Guid? LessonId, Guid? TaskId, string DisplayName, string MimeType, string MediaType, string ContentUrl);
public sealed record CourseReviewSnapshot(Guid CourseId, string OwnerUserId, Guid? PublishedVersionId,
    CourseVersionResponseDto Version, List<SectionResponse> Sections, List<CourseTaskResponse> Tasks,
    SubmissionEligibilityResponse Eligibility, List<ReviewDecisionResponse> Decisions, List<ReviewMediaResponse> Media, bool CanReview,
    List<FlaggedVideoResponse>? FlaggedVideos = null);
