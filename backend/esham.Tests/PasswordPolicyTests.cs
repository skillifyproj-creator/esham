using esham.BLL.Services;
using Xunit;

namespace esham.Tests;

public sealed class PasswordPolicyTests
{
    [Theory]
    [InlineData("Strong#123", true)]
    [InlineData("Aa1!aaaa", true)]
    [InlineData("strong#123", false)]   // no uppercase
    [InlineData("STRONG#123", false)]   // no lowercase
    [InlineData("Strong#abc", false)]   // no number
    [InlineData("Strong1234", false)]   // no symbol
    [InlineData("St#1", false)]         // too short
    [InlineData("Strong 123", false)]   // a space is not a symbol
    [InlineData(null, false)]
    public void Requires_upper_lower_number_and_symbol(string? password, bool expected) =>
        Assert.Equal(expected, PasswordPolicy.IsStrong(password));
}
