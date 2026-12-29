using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Controls;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    void ActionForm(Panel host, string operation, string route, string title, JToken seed, params string[] pinned)
    {
        if (!CanEdit(operation, route)) return;
        Put(host, Btn(title, () => Workshop(title, operation, route, seed, pinned)));
    }
    bool CanEdit(string operation, string route) => user != null && Forms.Value[operation] is JObject spec &&
        (route.StartsWith("/admin/", StringComparison.Ordinal) ? EditorData.AdminAllowed(route, user) : FormValue.Allowed(spec, user));

    // Every control owns a reader. Only the active branch of a variant is submitted.
    Func<JToken?> Field(Page p, Panel host, JToken spec, JToken? source, string route, bool patch = false, string parent = "")
    {
        var key = spec.S("key"); var name = Label(key == "" ? parent : key); var kind = spec.S("type");
        if (spec["fixed"] != null) return () => spec["fixed"]!.DeepClone();
        if (kind == "null") return () => spec.Flag("required") ? JValue.CreateNull() : null;
        if (source?.Type == JTokenType.Null) source = null;
        var value = source ?? spec["initial"];
        if (kind == "object")
        {
            if (parent == "content" && spec.Rows("children").Any(x => x.S("key") == "styles"))
                return RichText(p, host, spec, value, route);
            var readers = new Dictionary<string, Func<JToken?>>();
            foreach (var child in spec.Rows("children"))
            {
                var k = child.S("key"); var existing = (value as JObject)?[k];
                if (child["fixed"] != null || child.S("type") == "null")
                {
                    readers[k] = Field(p, host, child, existing, route); continue;
                }
                if (k == "id" && child.S("format") == "uuid" && (existing != null || parent is "rates" or "variants" or "options" or "items" or "sections"))
                {
                    var id = existing?.DeepClone() ?? (child.Flag("required") ? new JValue(Guid.NewGuid().ToString()) : null);
                    readers[k] = () => id; continue;
                }
                var optional = !child.Flag("required") || child.Flag("nullable");
                var complex = child.S("type") is "object" or "array" or "variant";
                if (optional && (patch || complex || child.S("type") == "boolean" || child.Rows("values").Count > 0 || child.Flag("nullable")))
                {
                    var enabled = Check(host, Label(k) + (patch ? " ändern" : ""), !patch && (existing ?? child["initial"]) is JToken active && active.Type != JTokenType.Null);
                    var slot = Put(host, new StackPanel { Margin = new Thickness(16, 0, 0, 5) });
                    Func<JToken?>? read = null;
                    void Toggle()
                    {
                        slot.Visibility = enabled.IsChecked == true ? Visibility.Visible : Visibility.Collapsed;
                        if (enabled.IsChecked == true && read == null) read = Field(p, slot, child, existing, route, parent: k);
                    }
                    Toggle(); enabled.Checked += (_, _) => Toggle(); enabled.Unchecked += (_, _) => Toggle();
                    readers[k] = () => enabled.IsChecked == true ? read!() : child.Flag("nullable") && (child.Flag("required") || !patch && existing != null) ? JValue.CreateNull() : null;
                }
                else readers[k] = Field(p, host, child, existing, route, parent: k);
            }
            return () =>
            {
                var result = new JObject(); foreach (var field in readers) { var input = field.Value(); if (input != null) result[field.Key] = input; }
                return result;
            };
        }
        if (kind == "variant")
        {
            var choices = spec.Rows("choices"); var discriminator = spec.S("discriminator");
            var keys = choices.Select(x => x.S("kind")).ToList();
            if (value.S(discriminator) != "" && !keys.Contains(value.S(discriminator))) throw new InvalidDataException("Unbekannte Variante in „" + name + "“. Bitte aktualisiere die App.");
            var pick = Pick(host, name, keys.Select(Label), Math.Max(0, keys.IndexOf(value.S(discriminator))));
            var cache = new Dictionary<int, (StackPanel panel, Func<JToken?> read)>();
            var area = Put(host, new StackPanel()); Func<JToken?>? read = null;
            void Switch()
            {
                area.Children.Clear(); var index = pick.SelectedIndex; var choice = choices[index]!;
                if (!cache.TryGetValue(index, out var edit))
                {
                    var panel = new StackPanel();
                    var item = choice.S("kind") == value.S(discriminator) ? value : null;
                    edit = (panel, Field(p, panel, choice, item, route, parent: parent));
                    cache.Add(index, edit);
                }
                Put(area, edit.panel); read = edit.read;
            }
            Switch(); pick.SelectionChanged += (_, _) => Switch();
            return () => { var result = (JObject)read!()!; result[discriminator] = keys[pick.SelectedIndex]; return result; };
        }
        if (kind == "array")
        {
            if (key is "roles" or "details" or "scopes" or "show" or "kinds" or "views" && spec.Obj("item").Rows("values").Count > 0)
                return OptionChecks(host, spec, value);
            Section(host, name); var area = Put(host, new StackPanel()); var entries = new List<Func<JToken?>>();
            void Append(JToken? item, bool open = true)
            {
                if (spec.N("maxItems") > 0 && entries.Count >= spec.N("maxItems")) throw new InvalidDataException("Maximale Anzahl erreicht.");
                var panel = new StackPanel(); var group = Put(area, new Expander { Header = EntryTitle(name,item), Content = panel, IsExpanded = open, Margin = new Thickness(0, 3, 0, 9) });
                panel.Margin = new Thickness(14, 8, 0, 1);
                var read = Field(p, panel, spec.Obj("item"), item, route, parent: key); entries.Add(read);
                group.Collapsed += (_, _) => { try { group.Header = EntryTitle(name, read()); } catch (InvalidDataException) { group.Header = name + " · Angaben prüfen"; } };
                var row = Put(panel, Row());
                void Move(int offset)
                {
                    var index = entries.IndexOf(read) + offset; if (index < 0 || index >= entries.Count) return;
                    entries.Remove(read); entries.Insert(index, read); area.Children.Remove(group); area.Children.Insert(index, group);
                }
                Add(row, Btn("↑", () => Move(-1)), Btn("↓", () => Move(1)), Btn("Entfernen", () => { entries.Remove(read); area.Children.Remove(group); }));
            }
            if (value is JArray items) foreach (var item in items) Append(item, items.Count == 1 || key == "blocks" && items.Count <= 8);
            var optionsRow = Put(host, Row()); var variant = spec.Obj("item");
            if (variant.S("type") == "variant")
            {
                var types = variant.Rows("choices").Select(x => x.S("kind")).ToArray();
                var chooser = Pick(optionsRow, "Hinzufügen", types.Select(Label));
                Put(optionsRow, Btn("＋  Einfügen", () => Append(new JObject { [variant.S("discriminator")] = types[chooser.SelectedIndex] })));
            }
            else Put(optionsRow, Btn("＋  " + name, () => Append(null)));
            if (key == "media" && variant.S("type") == "object" && route.StartsWith("/posts",StringComparison.Ordinal))
                Put(optionsRow, Do("Datei hochladen …", async () => { var media = await Upload(p); if (media != null) Append(JObject.FromObject(new { media_id = media, is_locked = true })); }));
            return () =>
            {
                if (entries.Count < spec.N("minItems")) throw new InvalidDataException("Ergänze „" + name + "“.");
                var result = new JArray(); foreach (var read in entries) result.Add(read() ?? throw new InvalidDataException("Ein Eintrag ist leer."));
                return result;
            };
        }
        if (kind == "boolean")
        {
            var check = Check(host, name, value?.Value<bool>() ?? (key is "comments_enabled" or "is_visible"));
            return () => new JValue(check.IsChecked == true);
        }
        var options = spec.Rows("values"); var text = value.S();
        if (options.Count > 0)
        {
            LineOf(host, name, 13, true); var index = options.Select(x => x.S()).ToList().IndexOf(text);
            var picker = Pick(host, name, options.Select(v => Label(v.S())), Math.Max(0, index));
            return () => options[picker.SelectedIndex]!.DeepClone();
        }
        var format = spec.S("format");
        var hint = format == "date" ? " · JJJJ-MM-TT" : format == "date-time" ? " · Datum und Uhrzeit" : key.EndsWith("_minor", StringComparison.Ordinal) ? " · Rappen / Cent" : "";
        var lines = spec.N("maxLength") > 250 || key is "body" or "text" or "description" ? 3 : 1;
        var input = Input(host, name + hint + (spec.Flag("required") ? " *" : ""), text, lines, spec.N("maxLength") > 0 ? spec.N("maxLength") : 50000);
        var field = key == "" ? parent : key;
        if (format == "uuid" && EditorData.Purpose(route, field) is string purpose)
        {
            var actions = Put(host, Row());
            Put(actions, Do("Datei auswählen …", async () => { var id = await Upload(p, purpose); if (id != null) input.Text = id; }));
            if (route.Contains("/lessons") && field == "media_id")
                Put(actions, Do("Als Datei hochladen …", async () => { var id = await Upload(p, forceFile:true); if (id != null) input.Text = id; }));
            if (purpose == "public_image")
            {
                var image = Put(host,new StackPanel());
                Put(actions,Btn("Bild zeigen",()=>{image.Children.Clear();Photo(p,image,"/v1/images/"+Id(input.Text.Trim())+"/display",150);}));
            }
        }
        else if (format == "uuid" && EditorData.Lookup(field) is string url && (!url.StartsWith("/admin/",StringComparison.Ordinal) || route.StartsWith("/admin/",StringComparison.Ordinal)))
            ResourcePicker(p, host, input, url);
        if (format is "date" or "date-time") DateControl(host, input, format == "date-time");
        if (key.EndsWith("color",StringComparison.Ordinal) || key == "color" || key is "from" or "to" && text.StartsWith("#",StringComparison.Ordinal)) Swatches(host,input);
        return () => FormValue.ParseValue(spec, input.Text, name);
    }
}
