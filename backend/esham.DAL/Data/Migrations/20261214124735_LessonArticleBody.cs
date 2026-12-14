using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace esham.DAL.Data.Migrations
{
    /// <inheritdoc />
    public partial class LessonArticleBody : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ArticleBodyAr",
                table: "Lessons",
                type: "nvarchar(max)",
                maxLength: 20000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ArticleBodyEn",
                table: "Lessons",
                type: "nvarchar(max)",
                maxLength: 20000,
                nullable: true);

            // Existing article lessons kept their text in the description; carry it over so nothing disappears.
            // EXEC defers compiling the UPDATE until the new columns exist in the same script batch.
            migrationBuilder.Sql("EXEC(N'UPDATE Lessons SET ArticleBodyAr = DescriptionAr, ArticleBodyEn = DescriptionEn WHERE ContentType = ''article'';');");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ArticleBodyAr",
                table: "Lessons");

            migrationBuilder.DropColumn(
                name: "ArticleBodyEn",
                table: "Lessons");
        }
    }
}
