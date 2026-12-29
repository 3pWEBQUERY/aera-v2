using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;
namespace Ovateo;

internal static class Guides
{
    public static string Quantity(decimal amount, string unit) =>
        ((amount > 0 ? amount.ToString("0.###", CultureInfo.GetCultureInfo("de-CH")) + " " : "") + unit).Trim();
    public static IEnumerable<string> Shopping(IEnumerable<JToken> recipes)
    {
        return recipes.Where(x => !x.Flag("changed")).SelectMany(x => x.Rows("ingredients"))
            .GroupBy(x => (title: x.S("title").Trim().ToLowerInvariant(), unit: x.S("unit"), measured: x.Value<decimal>("amount") > 0))
            .Select(g => (Quantity(g.Sum(x => x.Value<decimal>("amount")), g.Key.unit) + " " + g.First().S("title")).Trim());
    }
    public static JObject Progress(JObject episode, int revision, int[] done, int servings, DateTime? planned, string note)
    {
        if (servings is < 1 or > 50 || note.Length > 500 || revision < 0 || done.Distinct().Count() != done.Length ||
            done.Any(i => i < 0 || i >= episode.Obj("content").Rows("steps").Count)) throw new InvalidDataException("Prüfe die gewählten Schritte und Portionen.");
        return JObject.FromObject(new
        {
            id = episode.S("id"),
            version = episode.N("version"),
            revision,
            done = done.OrderBy(i => i).ToArray(),
            servings,
            planned_on = planned?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            note = note.Trim()
        });
    }
}
