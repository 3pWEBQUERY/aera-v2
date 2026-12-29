using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Globalization;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    static bool PostAction(string method,string rest,JToken item) => rest switch
    {
        "/publish"=>item.S("status") is "draft" or "scheduled",
        "/unschedule"=>item.S("status")=="scheduled",
        "/archive"=>item.S("status")=="published",
        "/pin"=>item.S("status")=="published" && (method=="delete")==item.Flag("pinned"),
        "/restore"=>item.S("status")=="archived",
        ""=>method=="delete" || item.S("status") is "draft" or "scheduled" or "published",
        _=>true
    };

    static string StudioActionName(string template,string method,string rest) => (method+" "+template+rest) switch
    {
        "post /admin/system-messages"=>"Systemmeldung verfassen","post /admin/fee-rules"=>"Gebührenregel erstellen",
        "post /admin/users"=>"Konto anlegen","post /admin/moderation-actions"=>"Massnahme ergreifen",
        "patch /admin/reports/:id"=>"Status und Zuweisung","post /admin/moderation-actions/:id/lift"=>"Massnahme aufheben",
        "post /admin/creators/:id/review"=>"Prüfung abschliessen","post /admin/scans/:id/decision"=>"Prüfergebnis erfassen",
        "put /admin/feature-flags/:id"=>"Funktionsschalter ändern","post /broadcasts"=>"Rundnachricht schreiben",
        "post /products"=>"Produkt anlegen","post /courses"=>"Kurs erstellen","post /tiers"=>"Stufe erstellen",
        "post /products/:id/license-keys"=>"Lizenzschlüssel hinzufügen","delete /products/:id/license-keys"=>"Unbenutzte Schlüssel löschen",
        "post /wishlist/items"=>"Wunsch hinzufügen","post /wishlist/import"=>"Wunsch importieren",
        "put /booking-settings/calendar"=>"Kalender anbinden","post /booking-settings/feed"=>"Kalenderlink erzeugen",
        "delete /booking-settings/feed"=>"Kalenderlink sperren","post /creators/me/review-request"=>"Prüfung anfordern",
        "post /stream-messages/moderator-link"=>"Moderationslink erzeugen","delete /stream-messages/moderator-link"=>"Moderationslink sperren",
        "post /payout-account/link"=>"Verifizierung bei Stripe","post /payout-account"=>"Auszahlungen einrichten",
        "patch /payout-account"=>"Auszahlungsrhythmus","patch /shop/orders/:id"=>"Versand und Rückgabe bearbeiten",
        "post /imports"=>"CSV importieren","post /imports/:id/invite"=>"Einladungen versenden",
        "post /link-page/requests/read"=>"Alle als gelesen markieren",
        "patch /posts/:id"=>"Beitrag bearbeiten","post /creators/me/highlight-clips/:id/download"=>"Videoclip speichern",
        _=>ActionName(method,rest)
    };

    bool StudioTop(Panel bar,string root,JObject data)
    {
        void Action(string name,string op,JToken? seed=null,params string[] pinned)=>ActionForm(bar,op,op.Split(' ')[1],name,seed??new JObject(),pinned);
        switch(root)
        {
            case "/admin/users":Put(bar,Btn("Supportzugriff",()=>Support()));break;
            case "/episodes/studio":
                Put(bar,Btn("Live-Regie",LiveDirector,true));
                Action("Neue Folge","post /episodes/save");Action("Vorlage und Erscheinungsbild","post /episodes/template");return true;
            case "/ecosystem/studio":
                Action("Mediakit bearbeiten","put /ecosystem/setup",data.Obj("setup"));
                Action("Werbung kennzeichnen","put /ecosystem/disclosure");
                Action("Zugang erstellen","post /extensions/create");
                foreach(var app in data.Rows("apps"))
                {
                    var seed=new JObject{["id"]=app.S("id")};
                    Action(app.Title()+" · Schlüssel erneuern","post /extensions/rotate",seed,"id");
                    Action(app.Title()+" · Widerrufen","post /extensions/revoke",seed,"id");
                }
                return true;
            case "/creators/me/highlights":Put(bar,Btn("Vorhandenes Video auswählen",HighlightVideos));break;
            case "/discord":if(data["server"] is not JObject)return true;break;
            case "/posts":Put(bar,Btn("Kalender",()=>EditorialMonth(DateTime.Today)));break;
        }
        return false;
    }

    void SpecialDetail(Page p, Panel bar,string root,string path,JObject row,JObject detail)
    {
        if(root.StartsWith("/admin/",StringComparison.Ordinal))AdminActions(p,bar,root,path,row,detail);
        switch(root)
        {
            case "/forums":
                Put(bar,Btn("Mitglieder und Abzeichen",()=>ForumMembers(row)));
                if(row.S("kind")!="chat")Put(bar,Btn("Wiki und Versionen",()=>ForumWiki(row)));break;
            case "/courses":CourseWorkspace(p,path,detail);break;
            case "/shop/orders":ShipmentTools(p,bar,row);break;
            case "/wishlist":
                if(row.N("raised_minor")+row.N("reserved_minor")==0)ActionForm(bar,"post /wishlist/items","/wishlist/items","Wunsch bearbeiten",row,"id");
                ActionForm(bar,"post /wishlist/organize","/wishlist/organize","Wunsch organisieren",row,"id");break;
            case "/episodes/studio":
                var prior=JObject.FromObject(new{id=row.S("id"),version=row.N("version")});
                ActionForm(bar,"post /episodes/save","/episodes/save","Folge bearbeiten",new JObject{["content"]=row["content"],["prior"]=prior,["publish"]=row.Flag("published")});
                ActionForm(bar,"post /episodes/control","/episodes/control","Live steuern",prior,"id","version");break;
            case "/imports":
                foreach(var tier in detail.Rows("tiers"))
                {
                    var seed=new JObject{["tier_mapping"]=new JArray(new JObject{["import_tier_id"]=tier.S("id"),["tier_id"]=tier["tier_id"]})};
                    ActionForm(bar,"patch /imports/:id",path,"Stufe zuordnen · "+tier.Title(),seed);
                }
                break;
            case "/members":
                Put(bar,Do("Community-Rechte",async()=>{var me=await Get(p,"/creators/me");MemberRights("/creators/"+Id(me.S("handle"))+"/moderation",row.S("user_id"),row.Title());}));break;
            case "/retention/loyalty":
                Put(bar,Btn("Vorschau",()=>Records("Treueprämie","/retention/loyalty/reach?months="+row.N("months"))));break;
            case "/posts":
                if(detail.S("status")!="blocked")Put(bar,Btn("Duplizieren",()=>Workshop("Kopie als Entwurf","post /posts","/posts",detail)));break;
        }
    }

    void DesignPage(string title,string path,string area)=>Workshop(title,"patch "+path.Split('?')[0],path,new JObject { ["design"]=area });

    void TranslatePage(string locale="")=>Go("Übersetzung",async p=>
    {
        const string path="/creators/me/translation";var data=await Get(p,Param(path,"locale",locale));
        Header(p,"Übersetzung","Original   ·   "+data.S("page_locale").ToUpperInvariant());
        var languages=Put(p,Row());
        foreach(var lang in new[]{"de","en","es","fr","it","nl","pt"}.Where(x=>x!=data.S("page_locale")))
            Put(languages,Btn(lang.ToUpperInvariant(),()=>TranslatePage(lang),lang==data.S("locale")));
        var publish=Check(p,"Übersetzung veröffentlichen",data.Flag("is_published"));
        var missing=Check(p,"Nur fehlende Texte");
        var list=Put(p,new StackPanel());var all=data.Rows("texts");
        var texts=all.Select(x=>x.S("text")).ToArray();var offset=0;
        void Refresh()
        {
            list.Children.Clear();
            var indices=Enumerable.Range(0,all.Count).Where(i=>missing.IsChecked!=true || texts[i].Trim()=="").ToArray();
            if(offset>=indices.Length)offset=0;
            foreach(var i in indices.Skip(offset).Take(20))
            {
                var area=Card(list);LineOf(area,Label(all[i].S("group")),12,true,Blue);LineOf(area,all[i].S("source"));
                var field=Input(area,"Übersetzung",texts[i],2);field.TextChanged+=(_,_)=>texts[i]=field.Text;
            }
            var pager=Put(list,Row());
            if(offset>0)Put(pager,Btn("Vorherige",()=>{offset-=20;Refresh();scroll.ScrollToTop();}));
            if(offset+20<indices.Length)Put(pager,Btn("Weitere",()=>{offset+=20;Refresh();scroll.ScrollToTop();}));
        }
        missing.Click+=(_,_)=>{offset=0;Refresh();};Refresh();
        Put(p,Do("Übersetzungen speichern",async()=>
        {
            if(!Confirm("Texte für "+data.S("locale").ToUpperInvariant()+" speichern?"))return;
            await Change(path,"PUT",new{locale=data.S("locale"),is_published=publish.IsChecked==true,texts=all.Select((x,i)=>new{source=x.S("source"),text=texts[i].Trim()}).ToArray()});
        },true));
    });

    void EditorialMonth(DateTime month)=>Go("Redaktionskalender",async p=>
    {
        var start=new DateTime(month.Year,month.Month,1);var end=start.AddMonths(1);
        Header(p,start.ToString("MMMM yyyy",CultureInfo.GetCultureInfo("de-CH")));
        var toolbar=Put(p,Row());Add(toolbar,Btn("‹ Vormonat",()=>EditorialMonth(start.AddMonths(-1))),Btn("Heute",()=>EditorialMonth(DateTime.Today)),Btn("Folgemonat ›",()=>EditorialMonth(end)),Btn("Neuer Beitrag",Draft,true));
        string Timestamp(DateTime d)=>d.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'",CultureInfo.InvariantCulture);
        var path=Param(Param("/posts","from",Timestamp(start)),"to",Timestamp(end));
        var articles=new List<JToken>();string cursor="";
        do
        {
            var page=await Get(p,Param(path,"cursor",cursor));articles.AddRange(page.Rows());
            var next=page.S("next_cursor");if(cursor==next)break;cursor=next;
        }while(cursor!="");
        var dated=articles.Select(a=>(post:a,time:DateTimeOffset.TryParse(a.FirstText("publish_at","published_at"),out var date)?date.LocalDateTime:DateTime.MinValue)).OrderBy(a=>a.time);
        foreach(var day in dated.GroupBy(a=>a.time.Date))
        {
            var box=Card(p);Section(box,day.Key.ToString("dddd, dd. MMMM",CultureInfo.GetCultureInfo("de-CH")));
            foreach(var entry in day)Put(box,Btn(entry.time.ToString("HH:mm")+"   ·   "+entry.post.Title()+"   ·   "+Label(entry.post.S("status")),()=>RecordDetail("Beitrag","/posts",(JObject)entry.post,true)));
        }
        if(articles.Count==0)LineOf(p,"In diesem Monat sind keine Beiträge geplant oder veröffentlicht.");
    });

    void HighlightVideos()=>Go("Video auswählen",async p=>
    {
        foreach(var video in (await Get(p,"/creators/me/highlight-sources")).Rows())
        {
            var box=Card(p);Header(box,video.Title());
            ActionForm(box,"post /creators/me/highlights","/creators/me/highlights","Highlights erstellen",new JObject{["media_id"]=video.FirstText("id","media_id")},"media_id");
        }
    });

    void Plans()=>Go("Tarif und Rechnungen",async p=>
    {
        const string path="/creators/me/plan";var now=await Get(p,path);var options=await Get(p,"/plans");
        Header(p,"Dein Tarif",Label(now.S("plan")));Describe(Card(p),now);
        Put(p,Btn("Rechnungen",()=>Go("Rechnungen",async view=>
        {
            var invoices=await Get(view,path+"/invoices");
            if(invoices.Rows().Count==0)LineOf(view,"Keine Rechnungen vorhanden.");
            foreach(var invoice in invoices.Rows())
            {
                var area=Card(view);Header(area,invoice.Obj("total").Money(),DateText(invoice.S("paid_at")));
                if(invoice.S("url")!="")Put(area,Btn("Rechnungslink kopieren",()=>Clipboard.SetText(Secure(invoice.S("url")).AbsoluteUri)));
            }
        })));
        foreach(var item in options.Rows())
        {
            var plan=item.S("code");var area=Card(p);Header(area,Label(plan),item.Obj("monthly_price").Money()+" pro Monat");Describe(area,item);
            if(plan==now.S("plan") && now.S("pending_plan")=="" && !now.Flag("cancel_at_period_end"))continue;
            var key=Guid.NewGuid().ToString();
            Put(area,Do("Wechsel prüfen",async()=>
            {
                string review="";
                if(now.S("plan")!="standard")
                {
                    var check=await api.Send(path+"/preview","POST",new{plan},p.Token);
                    review="\nSofort fällig   "+check.Obj("due_now").Money()+"\nWirksam ab   "+DateText(check.S("effective_at"));
                }
                if(!Confirm("Tarif "+Label(plan)+" für "+item.Obj("monthly_price").Money()+" pro Monat verbindlich wählen?"+review))return;
                var result=await api.Send(path,"POST",new{plan,desktop=CheckoutPlatform},p.Token,key);
                if(result.S("checkout_url")!="")
                {
                    var link=PaymentUri(result.S("checkout_url"));
                    if(Confirm("Zum Abschluss ist eine Zahlung bei Stripe erforderlich. Sicheren Zahlungslink kopieren?"))Clipboard.SetText(link.AbsoluteUri);
                }
                Reload();
            },true));
        }
    });
}
