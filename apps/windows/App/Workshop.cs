using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    // Each section uses the same typed controls as the smaller single-action sheets.
    // Preserve any new API fields in a final group rather than silently dropping them.
    static string[] Layout(string operation) => operation switch
    {
        "post /posts" or "patch /posts/:id" => new[]{"Beitrag|type title blocks link_url poll","Medien|media","Zugang und Preise|access prices locked_visibility sales_rules","Vorschau und Auslieferung|preview_settings lock_message send_as_email comments_enabled","Einordnen|tags collection_ids"},
        "patch /pages/home" or "patch /pages/links" => new[]{"Seitenaufbau|sections","Darstellung und Verzeichnis|settings","Suche und Teilen|seo_title seo_description og_image_media_id"},
        "patch /creators/me/theme" => new[]{"Farben und Schrift|accent_color background_color text_color mode font layout","Beitragsansicht|post_display","Logo und Profile|logo_media_id logo_is_svg logo_color social_links hide_platform_badge"},
        "patch /creators/me" => new[]{"Profil|name bio locale avatar_media_id avatar_crop cover_media_id cover_crop","Vorgaben|post_defaults preview_defaults watermark_downloads","Weitere Einstellungen|podcast_enabled avatar_pack own_avatar_pack_id retention_discount"},
        "post /products" or "patch /products/:id" => new[]{"Produkt|kind name description cover_media_id","Dateien|file_media_ids","Versandartikel und Varianten|goods","Verkauf|prices status"},
        "post /tiers" or "patch /tiers/:id" => new[]{"Mitgliedschaft|name description benefits member_limit","Bild und Platzierung|image_media_id image_placement image_crop","Preise und Probezeit|prices trial_days trial_text giftable status"},
        "post /bundles" or "patch /bundles/:id" => new[]{"Paket|name description cover_media_id","Inhalt|product_ids course_ids","Verkauf|prices status"},
        "post /courses" or "patch /courses/:id" => new[]{"Kurs|name description cover_media_id certificate","Zugang und Preise|tier_ids prices status"},
        "post /courses/:id/lessons" or "patch /courses/:id/lessons/:id" => new[]{"Lektion|module_id kind title blocks","Video oder Datei|media_id","Wissensprüfung|quiz"},
        "put /shop/settings" => new[]{"Versandarten und Zonen|rates member_free","Absender und Abholung|origin pickup_info","Rückgabe|returns"},
        "put /booking-settings" => new[]{"Wochenplan|hours","Fristen|gap_minutes notice_hours ahead_days cancel_hours","Abwesenheit|away_from away_until"},
        "post /broadcasts" or "put /broadcasts/:id" => new[]{"Nachricht|body media_ids unlock_price","Empfänger|filter","Versand|send_as_email send_at"},
        "post /overlay-widgets" or "put /overlay-widgets/:id" or "post /alert-widgets" or "put /alert-widgets/:id" => new[]{"Einblendung|name kind item_count period","Gestaltung|design","Ereignisse|rules"},
        "post /episodes/save" => new[]{"Folge und Schritte|content","Veröffentlichen|publish"},
        "post /automations" or "put /automations/:id" => new[]{"Auslöser|name trigger tier_ids item_ids","Ablauf|steps once enabled"},
        "post /forums" or "patch /forums/:id" => new[]{"Community|name description kind icon cover_media_id","Regeln und Zugang|rules titles_public show_ranking access","Moderation|auto flairs"},
        _ => Array.Empty<string>()
    };

    void Workshop(string title, string operation, string route, JToken data, params string[] pinned) => Go(title,async p=>
    {
        if (!CanEdit(operation,route)) return;
        var method=operation.Split(' ')[0].ToUpperInvariant();
        var seed=EditorData.Seed(operation,data.S("design")!="" ? await Get(p,route) : data);
        if (operation=="patch /courses/:id/lessons/:id") seed=EditorData.Seed(operation,await Get(p,route));
        var schema=Forms.Value.Obj(operation)["body"]?.DeepClone() as JObject;
        var groups=Layout(operation);
        if(data.S("design")=="/studio/suche" || data.S("design")=="/studio/beitragsansicht")
        {
            var keys=data.S("design")=="/studio/suche"?new[]{"seo_title","seo_description","og_image_media_id","updated_at"}:new[]{"post_display"};
            foreach(var child in schema.Rows("children").Where(x=>!keys.Contains(x.S("key"))).ToList())child.Remove();
        }
        if(operation=="post /admin/moderation-actions" && !IsAdmin)
            foreach(var option in schema.Rows("children").First(x=>x.S("key")=="action").Rows("values").Where(x=>x.S()=="hold_payouts").ToList())option.Remove();
        var post=operation is "post /posts" or "patch /posts/:id";
        var sourceName=seed.FirstText("title","name","display_name","email","file_name","label","key","subject");
        Header(p,title,sourceName);
        var top=Put(p,Row());
        var preview=Put(p,new StackPanel { Visibility=Visibility.Collapsed });
        var edit=Put(p,new StackPanel());
        var readers=new List<Func<JToken?>>();
        var locked = new HashSet<string>(pinned);
        if(operation.StartsWith("patch /pages/",StringComparison.Ordinal))locked.Add("updated_at");
        if(operation=="post /episodes/save")locked.Add("prior");
        if(operation=="put /ecosystem/setup")locked.Add("revision");
        if(operation=="put /forums/:id/wiki")locked.Add("revision");
        if(operation=="patch /posts" && seed.Rows("post_ids").Count>0)
        {
            locked.Add("post_ids");LineOf(edit,seed.Rows("post_ids").Count+" ausgewählte Beiträge",15,true);
        }
        if(schema!=null)
        {
            foreach(var field in schema.Rows("children").OfType<JObject>())
            {
                var key=field.S("key");
                if(locked.Contains(key))field["fixed"]=seed[key]?.DeepClone()??JValue.CreateNull();
                if (post && key is "blocks" or "media" or "access" or "comments_enabled" or "send_as_email" or "type" or "title") field["required"]=true;
                if(operation.StartsWith("patch /pages/",StringComparison.Ordinal)&&key=="sections")field["required"]=true;
                if (key=="id" && operation=="post /wishlist/items" && seed.S("id")!="")field["fixed"]=seed.S("id");
            }
            if(groups.Length==0) readers.Add(Field(p,Card(edit),schema,seed,route,method=="PATCH" && operation!="patch /shop/orders/:id"));
            else
            {
                var remaining=schema.Rows("children").ToList();
                foreach(var group in groups.Concat(new[]{"Weitere Angaben|"}))
                {
                    var parts=group.Split('|');var names=parts[1].Split(' ');
                    var included=parts[1]==""?remaining.ToArray():names.SelectMany(k=>remaining.Where(x=>x.S("key")==k)).ToArray();
                    if(included.Length==0)continue;
                    var sub=new JObject{["type"]="object",["children"]=new JArray(included)};
                    foreach(var child in included)remaining.Remove(child);
                    var body=new StackPanel { Margin=new Thickness(0,12,0,0) };
                    if(included.Any(x=>x["fixed"]==null))
                    {
                        var box=Card(edit);
                        Put(box,new Expander{Header=Txt(parts[0],17,true),Content=body,IsExpanded=readers.Count==0});
                    }
                    readers.Add(Field(p,body,sub,seed,route));
                }
            }
        }
        JObject ReadAll()
        {
            var value=new JObject();
            foreach(var reader in readers)
                if(reader() is JObject section)foreach(var property in section.Properties())value[property.Name]=property.Value;
            return value;
        }
        JObject? baseline=null;
        if(groups.Length>0 && method=="PATCH")
        {
            try{ baseline=ReadAll(); }
            catch(InvalidDataException){LineOf(edit,"Bitte prüfe die bestehenden Angaben vor dem Speichern.",14,true);}
        }
        if(groups.Length>0 || operation.Contains("/wiki") || operation.StartsWith("post /fm/studio/edit",StringComparison.Ordinal))
        {
            Put(top,Btn("Vorschau",()=>
            {
                var value=ReadAll();preview.Children.Clear();
                Put(preview,Btn("Zurück zum Bearbeiten",()=>{preview.Visibility=Visibility.Collapsed;edit.Visibility=Visibility.Visible;top.Visibility=Visibility.Visible;}));
                Preview(p,preview,value,operation);
                edit.Visibility=top.Visibility=Visibility.Collapsed;preview.Visibility=Visibility.Visible;scroll.ScrollToTop();
            }));
        }
        var footer=Put(edit,Row());
        var action=schema==null?title:post && operation=="post /posts"?"Entwurf speichern":method is "PATCH" or "PUT"?"Änderungen speichern":title;
        string nonce=Guid.NewGuid().ToString();string? last=null;
        var saving=false;
        async Task Save()
        {
            if(saving || !CanEdit(operation,route))return;
            var fields=ReadAll();
            var value=schema==null?null:EditorData.Payload(operation,fields,seed,baseline);
            var warning=route switch
            {
                _ when route.StartsWith("/broadcasts",StringComparison.Ordinal) => "Die Nachricht kann sofort versandt werden.",
                _ when route.StartsWith("/team/members",StringComparison.Ordinal) => "Die Zugriffsrechte im Team ändern sich.",
                _ when route.EndsWith("/refund",StringComparison.Ordinal) => "Hiermit löst du eine verbindliche Erstattung aus.",
                _ when route.EndsWith("/publish",StringComparison.Ordinal) => value.S("publish_at")==""?"Der Beitrag erscheint sofort.":"Geplanter Termin  ·  "+ DateText(value.S("publish_at")),
                _ when operation=="patch /posts" => value.Rows("post_ids").Count+" Beiträge sind betroffen.",
                _ when operation=="post /episodes/save" && value.Flag("publish") => "Diese Folge wird veröffentlicht.",
                _ when route.StartsWith("/admin/",StringComparison.Ordinal) => "Die Änderung wird in der Plattformverwaltung wirksam.",
                _ when seed.S("status")=="published" => "Änderungen werden auf der veröffentlichten Seite sichtbar.",
                _ => ""
            };
            if(!Confirm(string.Join("\n",new[]{ action+"?",sourceName,warning }.Where(s=>s!=""))))return;
            var fingerprint=value?.ToString()??"";
            if(last!=fingerprint){last=fingerprint;nonce=Guid.NewGuid().ToString();}
            saving=true;edit.IsEnabled=top.IsEnabled=false;
            try
            {
                var result=await api.Send(route,method,value,p.Token,nonce);
                if(post && operation=="post /posts" && result.S("id")!="")
                {
                    history.Pop();RecordDetail("Beiträge","/posts",result,true);return;
                }
                if(operation=="post /creators/me/highlight-clips/:id/download" && result.S("url")!="")
                {
                    await Download(Secure(result.S("url")),seed.Title()+".mp4",p.Token);Back();return;
                }
                if(result.FirstText("source_url","url","feed_url","moderator_url","overlay_url","download_url") is {Length:>0} link)
                {
                    var uri=Secure(link);
                    if(Confirm("Der erzeugte Link kann Zugriff auf private Daten geben. In die Zwischenablage kopieren?")) Clipboard.SetText(uri.AbsoluteUri);
                }
                if(route.StartsWith("/extensions/",StringComparison.Ordinal)&&result.S("token") is {Length:>0} token)
                {
                    if(Confirm("Der Zugangsschlüssel wird nur einmal ausgegeben. Jetzt in die Zwischenablage kopieren?")) Clipboard.SetText(token);
                }
                if(result.Rows("failed").Count>0)
                {
                    edit.Children.Clear();top.Children.Clear();
                    Header(edit,result.S("updated")+" aktualisiert",result.Rows("failed").Count+" Änderungen sind fehlgeschlagen.");
                    foreach(var item in result.Rows("failed"))Describe(Card(edit),item);
                    Put(edit,Btn("Zur Übersicht",Back));return;
                }
                if(method=="DELETE" && history.Count>2 && RemovedDetail(operation))history.Pop();
                Back();
            }
            finally{ saving=false;edit.IsEnabled=top.IsEnabled=true; }
        }
        Put(footer,Do(action,Save,true));
        if(groups.Length>0)Put(top,Do(action,Save,true));
    });
    static bool RemovedDetail(string operation) => operation.EndsWith("/:id",StringComparison.Ordinal) &&
        operation.Split(':').Length==2 && !operation.Contains("highlight-clips") && !operation.Contains("extensions") && !operation.Contains("moderation/bans");

    void Preview(Page p,Panel host,JObject data,string operation)
    {
        var body=Card(host);
        var intro=data.Obj("content");var info=data.Obj("input");
        var settings=data.Obj("settings");
        var display=data.Obj("post_display");
        var color=data.S("accent_color");if(color=="")color=settings.S("accent_color");
        var accent=IsHex(color)?color:Blue;
        var caption=data.FirstText("title","name","seo_title");
        if(caption=="")caption=intro.S("title");if(caption=="")caption=info.S("headline");
        LineOf(body,caption==""?"Vorschau":caption,27,true);
        foreach(var id in new[]{data.S("cover_media_id"),data.S("image_media_id"),intro.S("cover"),data.S("logo_media_id")})
            if(Guid.TryParse(id,out _))Photo(p,body,"/v1/images/"+Id(id)+"/display",185);
        foreach(var s in new[]{data.FirstText("description","body","bio","link_url"),intro.S("intro"),info.S("teaser"),info.S("story"),settings.S("intro")})
            if(s!="")LineOf(body,s,16);
        foreach(var block in data.Rows("blocks"))
        {
            var kind=block.S("kind");var content=block.Obj("content");
            if(kind.StartsWith("paywall_",StringComparison.Ordinal)){ LineOf(body,Label(kind),13,true,Blue);continue;}
            var text=content.S("text");
            if(kind=="list")text=string.Join("\n",text.Split('\n').Select((line,i)=>(content.Flag("ordered")?(i+1)+". ":"•  ")+line));
            var paragraph=LineOf(body,(kind=="quote"?"“":"")+text+(kind=="quote"?"”":""),kind=="heading"?22:16,kind=="heading");
            if(kind=="quote")paragraph.FontStyle=FontStyles.Italic;
            if(content.Rows("styles").Count>0 && text==content.S("text") && kind!="quote")Styled(paragraph,text,content.Rows("styles"));
        }
        foreach(var media in data.Rows("media"))LineOf(body,"▣   "+(media.S("title")==""?"Anhang":media.S("title"))+(media.Flag("is_locked")?"   ·   Geschützt":""));
        var poll=data.Obj("poll");if(poll.S("question")!="")Section(body,poll.S("question"));
        foreach(var answer in poll.Rows("options"))LineOf(body,"○   "+answer.S());
        foreach(var row in data.Rows("sections").Where(s=>s.Flag("is_visible")))
        {
            var content=row.Obj("content");var name=content.FirstText("title","name");
            var box=Card(body);LineOf(box,name==""?Label(row.S("kind")):name,18,true,accent);
            if(content.S("image_media_id") is {Length:>0} id)Photo(p,box,"/v1/images/"+Id(id)+"/display",150);
            foreach(var k in new[]{"text","note","url","place","email","phone","address","label","at"})if(content.S(k)!="")LineOf(box,content.S(k));
            foreach(var item in content.Rows("menu").Concat(content.Rows()))LineOf(box,string.Join("   ·   ",new[]{item.Title(),item.S("answer"),item.S("date"),item.S("quote"),item.S("author"),item.S("url")}.Where(s=>s!="")));
        }
        foreach(var step in intro.Rows("steps")){Section(body,step.Title());LineOf(body,step.S("note"));}
        foreach(var price in data.Rows("prices"))LineOf(body,price.Money()+"  "+Label(price.S("billing_interval")),17,true,accent);
        foreach(var rule in data.Rows("access"))LineOf(body,Label(rule.S("kind"))+"  "+DateText(rule.S("available_from")),14,true,Blue);
        if(operation=="patch /creators/me/theme")
        {
            var grid=Put(body,new System.Windows.Controls.Primitives.UniformGrid{Columns=display.S("view")=="list"?1:Math.Max(1,display.N("columns")>0?display.N("columns"):3)});
            for(int i=1;i<=6;i++)
            {
                var b=Card(grid);
                Put(b,new Border{Height=display.S("ratio")=="portrait"?165:84,Background=Brush(accent),CornerRadius=new CornerRadius(display.S("corners")=="square"?0:10)});
                if(display.S("title")!="hidden")LineOf(b,"Beitrag "+i,16,true);
            }
        }
        if(!operation.Contains("/posts") && !operation.Contains("/pages") && !operation.Contains("/theme") && !operation.Contains("episodes/save") && !operation.Contains("/wiki"))
            Describe(Card(host),data);
    }

    static void Styled(TextBlock block,string text,JArray styles)
    {
        block.Inlines.Clear();
        var points=styles.SelectMany(s=>new[]{s.N("from"),s.N("to")}).Concat(new[]{0,text.Length}).Where(n=>n>=0 && n<=text.Length).Distinct().OrderBy(n=>n).ToArray();
        for(int i=1;i<points.Length;i++)
        {
            var start=points[i-1];var part=new System.Windows.Documents.Run(text.Substring(start,points[i]-start));
            foreach(var style in styles.Where(s=>s.N("from")<=start && s.N("to")>=points[i]))
                switch(style.S("type"))
                {
                    case "bold":part.FontWeight=FontWeights.Bold;break;
                    case "italic":part.FontStyle=FontStyles.Italic;break;
                    case "strike":part.TextDecorations=TextDecorations.Strikethrough;break;
                    case "link":part.Foreground=Brush(Blue);part.TextDecorations=TextDecorations.Underline;part.ToolTip=style.S("href");break;
                    case "code":part.FontFamily=new System.Windows.Media.FontFamily("Consolas");break;
                    case "spoiler":part.Background=Brush(Line);break;
                }
            block.Inlines.Add(part);
        }
    }
}
