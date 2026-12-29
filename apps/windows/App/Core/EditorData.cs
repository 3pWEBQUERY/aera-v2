using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

// API views include labels, computed fields and media objects. Only the input schema
// determines what is sent back, including inside discriminated unions.
internal static class EditorData
{
    internal static JObject Seed(string operation, JToken data)
    {
        var o = data.DeepClone() as JObject ?? new JObject();
        foreach (var name in new[] { "cover", "avatar", "logo", "image", "og_image" })
        {
            if (o.Obj(name).S("media_id") is { Length: > 0 } id) o[name + "_media_id"] = id;
            if (o.Obj(name)["crop"] is JObject crop) o[name + "_crop"] = crop;
        }
        if (o.Obj("media").S("id") is { Length: > 0 } attachment) o["media_id"] = attachment;
        if (operation == "post /posts")
        {
            o["access"] ??= JArray.FromObject(new[] { new { kind = "public" } });
            o["blocks"] ??= JArray.FromObject(new[] { new { kind = "paragraph", content = new { text = "" } } });
            o["comments_enabled"] ??= true;
        }
        if (operation == "patch /posts/:id" || operation == "post /posts")
        {
            foreach (var file in o.Rows("media").OfType<JObject>())
                if (file.Obj("media").S("id") is { Length: > 0 } id) file["media_id"] = id;
            if (o["poll"] is JObject poll)
                poll["options"] = new JArray(poll.Rows("options").Select(x => x is JObject ? x.S("label") : x.S()));
        }
        if (operation == "patch /products/:id" && o["files"] is JArray files)
            o["file_media_ids"] = new JArray(files.Select(x => x.S("id")));
        if (operation == "put /courses/:id/order")
            o["modules"] = CourseOrder(o.Rows("modules"));
        if (operation == "post /episodes/save" && o["content"] == null)
            o["content"] = JObject.FromObject(new { servings = 1, closed = false });
        return o;
    }

    internal static JArray CourseOrder(JArray modules) => new JArray(modules.Select(module =>
        new JObject { ["id"] = module["id"], ["lesson_ids"] = new JArray(module.Rows("lessons").Select(x => x.S("id"))) }));

    internal static JObject Payload(string operation, JObject fields, JObject source, JObject? baseline = null)
    {
        var body = (JObject)fields.DeepClone();
        if (baseline != null && operation.StartsWith("patch ", StringComparison.Ordinal))
        {
            foreach (var item in body.Properties().ToList())
                if (JToken.DeepEquals(item.Value, baseline[item.Name])) item.Remove();
        }
        if (operation.StartsWith("patch /pages/", StringComparison.Ordinal))
        {
            if (source.S("updated_at") == "") throw new InvalidDataException("Bitte lade die Seite neu.");
            body["updated_at"] = source.S("updated_at");
        }
        if (operation is "post /posts" or "patch /posts/:id")
        {
            var type = fields.S("type");
            if (type == "poll" && fields["poll"] is not JObject) throw new InvalidDataException("Ergänze die Umfrage mit ihren Antworten.");
            if (type == "link" && fields.S("link_url") == "") throw new InvalidDataException("Ergänze die Adresse für den Link.");
            if (fields.Rows("access").Count == 0) throw new InvalidDataException("Lege fest, wer den Beitrag lesen kann.");
            if (body["blocks"] is JArray blocks)
            {
                var locked = false;
                foreach (var block in blocks)
                {
                    var kind = block.S("kind");
                    if (kind is not ("paywall_start" or "paywall_end")) continue;
                    if (locked == (kind == "paywall_start")) throw new InvalidDataException("Prüfe den Anfang und das Ende des geschützten Abschnitts.");
                    locked = !locked;
                }
            }
        }
        if (operation.StartsWith("patch ", StringComparison.Ordinal) && !body.Properties().Any(x => x.Name != "updated_at"))
            throw new InvalidDataException("Es gibt noch keine Änderungen.");
        return body;
    }

    internal static void AdjustStyles(JArray styles, string before, string after)
    {
        int left = 0, right = 0;
        while (left < Math.Min(before.Length, after.Length) && before[left] == after[left]) left++;
        while (right < Math.Min(before.Length, after.Length) - left && before[before.Length-1-right] == after[after.Length-1-right]) right++;
        var end = before.Length-right;
        var delta = after.Length-before.Length;
        foreach (var style in styles.ToList())
        {
            int a=style.N("from"), b=style.N("to");
            if (b<=left) continue;
            if (a>=end) { style["from"]=a+delta;style["to"]=b+delta;continue; }
            if (a>=left && b<=end || style.S("type")=="mention") {style.Remove();continue;}
            style["from"]=Math.Min(a,left);style["to"]=b>end?b+delta:left;
        }
    }

    internal static string? Purpose(string route, string field)
    {
        if (route.StartsWith("/creators/me/avatar-packs", StringComparison.Ordinal)) return field == "media_ids" ? "avatar_pack" : null;
        if (field == "file_media_ids") return "product";
        if (field == "sound_media_id") return "alert_sound";
        if (field == "media_ids" && (route.StartsWith("/broadcasts", StringComparison.Ordinal) || route.EndsWith("/deliver", StringComparison.Ordinal))) return "message";
        if (field == "media_id" && route == "/wishlist/items") return "public_image";
        if (field is "media_id" or "file_media_id" or "media_ids") return "content";
        if (field.EndsWith("_media_id", StringComparison.Ordinal) || field is "gallery" or "image" or "cover" or "thumbnail" or "crest" or "stadiumPhoto" or "trainingPhoto") return "public_image";
        return null;
    }

    internal static string? Lookup(string field) => field switch
    {
        "tier_id" or "tier_ids" or "box_tier" => "/tiers",
        "post_id" or "post_ids" or "posts" => "/posts",
        "collection_ids" => "/collections",
        "product" or "product_id" or "product_ids" => "/products",
        "course_id" or "course_ids" => "/courses",
        "bundle_id" => "/bundles",
        "package_ids" => "/request-types",
        "pricing_template_id" => "/pricing-templates",
        "forum_ids" => "/forums",
        "creator_id" => "/admin/creators",
        "segment_id" => "/segments",
        "own_avatar_pack_id" => "/creators/me/avatar-packs",
        _ => null
    };

    internal static bool AdminAllowed(string route, JObject user)
    {
        var roles = user.Rows("roles").Values<string>();
        if (roles.Contains("admin")) return true;
        var area = "/" + string.Join("/", route.TrimStart('/').Split('/').Take(2));
        return roles.Contains("moderator") && Areas.Any(a => a.Admin && a.Group == "Moderation" && a.Path == area);
    }
}
