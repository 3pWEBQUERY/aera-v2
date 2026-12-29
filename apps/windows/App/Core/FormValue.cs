using System;
using System.IO;
using System.Globalization;
using System.Linq;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;
namespace Ovateo;

internal static class FormValue
{
    public static bool Allowed(JToken spec, JObject user) => user["team"] is not JObject team ||
        spec.Rows("team").Any(role => role.S() == "any" || team.Rows("roles").Values<string>().Contains(role.S()));
    public static JToken? ParseValue(JToken spec, string raw, string name)
    {
        var text = raw.Trim(); var kind = spec.S("type"); var format = spec.S("format");
        var problem = new InvalidDataException("Prüfe das Feld „" + name + "“.");
        if (text.Length == 0)
        {
            if (spec.Flag("nullable")) return JValue.CreateNull();
            if (!spec.Flag("required")) return null;
            if (format != "") throw problem;
        }
        if (spec.Rows("values").Count > 0 && !spec.Rows("values").Any(x => x.S() == text)) throw problem;
        if (kind is "number" or "integer")
        {
            if (!decimal.TryParse(text.Replace(',', '.'), NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var n)
                || (spec["minimum"] != null && n < (decimal)spec["minimum"]!) || (spec["maximum"] != null && n > (decimal)spec["maximum"]!)) throw problem;
            if (kind == "integer") { if (decimal.Truncate(n) != n) throw problem; return new JValue((long)n); }
            return new JValue(n);
        }
        if (text.Length < spec.N("minLength") || spec.N("maxLength") > 0 && text.Length > spec.N("maxLength")) throw problem;
        if (format == "uuid" && !Guid.TryParseExact(text, "D", out _)) throw problem;
        if (format == "date" && !DateTime.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _)) throw problem;
        if (format == "date-time")
        {
            if (!DateTimeOffset.TryParse(text, CultureInfo.CurrentCulture, DateTimeStyles.AssumeLocal, out var date)) throw problem;
            return date.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture);
        }
        return new JValue(text);
    }
}
