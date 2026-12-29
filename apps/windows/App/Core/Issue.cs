using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;
namespace Ovateo;

internal sealed class Issue
{
    internal readonly JObject Book, Frame, Story, Snapshot;
    internal readonly JToken[] Players;
    internal readonly bool Retained;
    internal static readonly string[] Formations = { "4-3-3", "4-4-2", "3-5-2", "4-2-3-1" };
    internal Issue(JObject data, string requested = "")
    {
        Book = data.Obj("book"); Frame = data.Rows("frames").LastOrDefault() as JObject ?? new JObject();
        if (Book.S("id") == "" || Frame.S("id") == "" || requested != "" && requested != Frame.S("lineage") && requested != Frame.S("id"))
            throw new InvalidDataException("Diese Ausgabe ist nicht verfügbar.");
        Story = Frame.Obj("editorial"); Snapshot = Frame.Obj("data"); Retained = data.Flag("retained");
        Players = Has("squad") || Has("profiles") ? Snapshot.Rows("players").ToArray() : Array.Empty<JToken>();
    }
    internal bool Has(string section) => Story.Rows("sections").Any(x => x.S() == section);
    internal bool CanLineup => Has("lineup") && !Retained && !Book.Flag("archived") && Players.Length >= 11;
    internal JObject Collect(JObject album, string owner, bool collect, params string[] ids)
    {
        if (!Has("squad") || Retained || Book.Flag("archived") || !album.Flag("editable") ||
            string.IsNullOrEmpty(owner) || owner != album.S("owner"))
            throw new InvalidDataException("Dieses Sammelalbum kann nicht bearbeitet werden.");
        var players = ids.Distinct().ToArray();
        var roster = new System.Collections.Generic.HashSet<string>(Players.Select(x => x.S("id")));
        if (players.Length is < 1 or > 1500 || players.Any(x => x == "" || !roster.Contains(x)))
            throw new InvalidDataException("Wähle Spieler aus dieser Ausgabe.");
        return JObject.FromObject(new { book = Book.S("id"), stand = Frame.S("id"), owner, collect, players });
    }
    internal JObject Answer(JToken round, JObject answer)
    {
        var rules = round.Obj("rules");
        var kind = rules.S("kind");
        var allowed = rules.Rows("players").Select(x => x.S()).ToArray();
        var picked = answer.Rows("players").Select(x => x.S()).ToArray();
        if (Retained || Book.Flag("archived") || round.S("snapshot_id") != Frame.S("id") ||
            !Has(kind == "board" ? "board" : "community") || round.S("published_at") != "" || !round.Flag("eligible"))
            throw new InvalidDataException("Diese Runde steht nicht mehr zur Verfügung.");
        var valid = kind switch
        {
            "quiz" or "board" => answer["choice"]?.Type == JTokenType.Integer && answer.N("choice") >= 0 && answer.N("choice") < rules.Rows("choices").Count,
            "scouts" => allowed.Contains(answer.S("player")) && answer.S("text").Length <= 80,
            "manager" => picked.Length == 5 && picked.Distinct().Count() == 5 && picked.All(allowed.Contains) && picked.Contains(answer.S("captain")),
            _ => false
        };
        if (!valid) throw new InvalidDataException("Prüfe deine Auswahl für diese Runde.");
        return JObject.FromObject(new { op = "entry", kind = "answer", book = Book.S("id"), stand = Frame.S("id"), round = round.S("id"), body = answer });
    }
    internal JObject Lineup(string[] ids, string captain, string formation)
    {
        if (!CanLineup || ids.Length != 11 || ids.Distinct().Count() != 11 || ids.Any(x => x == "" || !Players.Any(player => player.S("id") == x))
            || !ids.Contains(captain) || !Formations.Contains(formation))
            throw new InvalidDataException("Wähle elf verschiedene Spieler und einen Kapitän aus dieser Elf.");
        return JObject.FromObject(new { op = "entry", kind = "lineup", book = Book.S("id"), stand = Frame.S("id"), body = new { players = ids, captain, formation } });
    }
}
