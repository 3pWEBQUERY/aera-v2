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
    bool IsAdmin => user.Rows("roles").Values<string>().Contains("admin");

    static JObject AdminSeed(JObject detail)
    {
        var seed=(JObject)detail.Obj("user").DeepClone();
        foreach(var key in new[]{"birth_date","locale"})seed[key]=detail[key];
        return seed;
    }

    void StudioFilters(Page p,string title,string route,Dictionary<string,string> current)
    {
        var root=route.Split('?')[0];
        var panel=new StackPanel();
        var options=Put(panel,Row());
        var queries=new List<Func<KeyValuePair<string,string>>>();
        string Initial(string name)=>current.TryGetValue(name,out var text)?text:"";
        void TextQuery(string name,string caption)
        {
            var text=Input(panel,caption,Initial(name),1,320);
            queries.Add(()=>new KeyValuePair<string,string>(name,text.Text.Trim()));
        }
        void Choices(string name,string description,string names)
        {
            var values=(" "+names).Split(' ');
            var column=Put(options,new StackPanel{Margin=new Thickness(0,0,10,4)});
            LineOf(column,description,13,true);
            var picker=Pick(column,description,values.Select(x=>x==""?"Standard":Label(x)),Math.Max(0,Array.IndexOf(values,Initial(name))));
            queries.Add(()=>new KeyValuePair<string,string>(name,values[picker.SelectedIndex]));
        }
        switch(root)
        {
            case "/posts":
                Choices("status","Veröffentlichung","draft scheduled published archived");
                TextQuery("query","Titel suchen");
                Put(options,Btn("Redaktionskalender",()=>EditorialMonth(DateTime.Today)));break;
            case "/admin/users":Choices("group","Kontotyp","creator member guest team suspended");TextQuery("query","Konto suchen");break;
            case "/admin/creators":Choices("review_status","Prüfstatus","pending approved rejected");TextQuery("query","Name oder Adresse");break;
            case "/admin/reports":Choices("status","Bearbeitungsstand","open in_review actioned dismissed");Choices("category","Grund","minor_safety illegal copyright harassment fraud adult spam other");break;
            case "/admin/scans":Choices("result","Prüfergebnis","pending clean flagged error");Choices("kind","Prüfung","virus prohibited_content manual_sample");break;
            case "/admin/payments":
                Choices("risk_level","Risiko","normal elevated highest");Choices("has_dispute","Streitfall","true false");Choices("has_refund","Erstattung","true false");
                TextQuery("receipt_number","Belegnummer");break;
            case "/admin/moderation-actions":TextQuery("target_id","Betroffener Eintrag");break;
            case "/admin/fee-rules":Choices("current","Nur aktuell gültige Regeln","true false");break;
            case "/admin/audit-log":TextQuery("actor_user_id","Handelndes Konto");TextQuery("target_id","Betroffener Eintrag");TextQuery("action","Aktion");break;
            case "/comments":Choices("filter","Kommentare","all open hidden");break;
            case "/payments":Choices("kind","Zahlungsart","subscription post product tip paid_message message_unlock request booking group_session question gift course bundle pass");
                TextQuery("from","Von · JJJJ-MM-TT");TextQuery("to","Bis · JJJJ-MM-TT");break;
            case "/members":
                var segment=Input(panel,"Segment",Initial("segment_id"));ResourcePicker(p,panel,segment,"/segments");
                queries.Add(()=>new KeyValuePair<string,string>("segment_id",segment.Text.Trim()));break;
            default:return;
        }
        var actions=Put(panel,Row());
        Add(actions,Btn("Filter anwenden",()=>Records(title,route,true,filters:queries.Select(x=>x()).Where(x=>x.Value!="").ToDictionary(x=>x.Key,x=>x.Value)),true),
            Btn("Zurücksetzen",()=>Records(title,route,true)));
        Put(p,new Expander{Header=Txt(current.Count>0?"Filter aktiv   ·   "+current.Count:"Suche und Filter",15,true,Blue),Content=panel,IsExpanded=current.Count>0 || root.StartsWith("/admin/",StringComparison.Ordinal),Margin=new Thickness(0,12,0,12)});
    }

    void BulkBar(Page p,Panel bar,string root,HashSet<string> selected)
    {
        string[] Selection()
        {
            if(selected.Count is <1 or >100)throw new InvalidDataException("Wähle zwischen 1 und 100 Einträgen.");
            return selected.ToArray();
        }
        if(root=="/posts")Put(bar,Btn("Auswahl bearbeiten",()=>Workshop("Zugang und Preise ändern","patch /posts","/posts",new JObject{["post_ids"]=new JArray(Selection())})));
        else Put(bar,Do("Auswahl freigeben",async()=>
        {
            var ids=Selection();
            if(!Confirm(ids.Length+" ausgewählte Uploads als unbedenklich freigeben?"))return;
            var result=await api.Send("/admin/scans/approve","POST",new{ids},p.Token);
            Reload();status.Text=result.S("approved")+" Uploads freigegeben";
        }));
    }

    void AdminActions(Page p,Panel bar,string root,string path,JObject row,JObject detail)
    {
        if(user==null || !EditorData.AdminAllowed(root,user))return;
        if(root=="/admin/users")
        {
            var seed=AdminSeed(detail);
            Put(bar,Btn("Supportzugriff",()=>Support(row.S("id"),row.Title())));
            Put(bar,Btn("Protokoll",()=>Records("Protokoll","/admin/audit-log",true,filters:new Dictionary<string,string>{{"target_id",row.S("id")}})));
            if(detail.Flag("own"))return;
            void TaskButton(string name,string method,string action)=>ActionForm(bar,method+" /admin/users/:id/"+action,path+"/"+action,name,seed);
            TaskButton("Plattformrolle ändern","put","role");
            if(seed.S("status")=="suspended")TaskButton("Entsperren","post","unsuspend");
            else TaskButton("Konto sperren","post","suspend");
            TaskButton("Alle Sitzungen beenden","post","sign-out");
            if(seed["deletion"] is JObject)TaskButton("Löschung aufheben","delete","deletion");
            else TaskButton("Löschung beantragen","post","deletion");
        }
        if(root=="/admin/scans" && row.S("preview_url")!="")Photo(p,Card(p),row.S("preview_url"),270);
        if(root=="/admin/reports")
        {
            var report=detail.Obj("report");
            if(report.S("status") is "open" or "in_review")
                Put(bar,Do("Prüfung übernehmen",async()=>
                {
                    if(Confirm("Diese Meldung dir zur Prüfung zuweisen?"))await Change(path,"PATCH",new {assigned_to=user.S("id"),status="in_review"});
                }));
            foreach(var option in detail.Rows("options").Where(x=>!x.Flag("active") && (x.S("action")!="hold_payouts" || IsAdmin)))
            {
                var op=option.S("action");var kind=option.S("target_type");
                var action=op=="block_content"?"Inhalt sperren":op=="hold_payouts"?"Auszahlungen anhalten":"Konto sperren";
                var seed=JObject.FromObject(new{report_id=row.S("id"),action=op,target_type=kind,target_id=option.S("target_id")});
                ActionForm(bar,"post /admin/moderation-actions","/admin/moderation-actions",action+" · "+Label(kind),seed,"report_id","action","target_type","target_id");
            }
            if(report.S("target_id")!="")Put(bar,Btn("Bisherige Massnahmen",()=>Records("Massnahmen","/admin/moderation-actions",true,filters:new Dictionary<string,string>{{"target_id",report.S("target_id")}})));
        }
        foreach(var previous in detail.Rows("actions").Where(x=>x.S("id")!="" && !x.Flag("lifted") && (x.S("action")!="hold_payouts" || IsAdmin)))
            ActionForm(bar,"post /admin/moderation-actions/:id/lift","/admin/moderation-actions/"+Id(previous.S("id"))+"/lift",Label(previous.S("action"))+" aufheben",new JObject());
    }

    // Keep private account data only in this view. Leaving it closes the audited session.
    void Support(string account="",string caption="")=>Go("Support",p=>
    {
        if(!IsAdmin)return Task.CompletedTask;
        var box=Card(p);Header(box,"Supportzugriff",caption);
        LineOf(box,"Dieser befristete Lesezugriff wird mit deiner Begründung protokolliert.");
        var target=Input(box,"E-Mail, Adresse oder Kontokennung",account,1,320);target.IsReadOnly=account!="";
        var reason=Input(box,"Begründung","",3,2000);
        Put(box,Do("Zugriff starten",async()=>
        {
            if(target.Text.Trim()=="" || reason.Text.Trim()=="")throw new InvalidDataException("Ergänze Konto und Begründung.");
            if(!Confirm("Protokollierten Supportzugriff für "+target.Text.Trim()+" starten?"))return;
            const string path="/admin/support-sessions";
            var session=await api.Send(path,"POST",new{account=target.Text.Trim(),reason=reason.Text.Trim()},p.Token);
            var current=path+"/"+Id(session.S("id"));bool ended=false;
            async Task End()
            {
                if(ended)return;
                await api.Send(current,"DELETE");ended=true;
            }
            p.Token.Register(async ()=>{try{await End();}catch(Exception){ /* Server enforces expiry independently. */ }});
            box.Children.Clear();Header(box,"Supportzugriff aktiv","Ablauf   ·   "+DateText(session.S("expires_at")));
            var end=Put(box,Do("Zugriff beenden",async()=>{await End();if(p==page)Back();},true));
            var info=Put(box,new StackPanel());
            var result=await Get(p,current+"/account");
            if(ended)return;
            Describe(info,result);
            if(DateTimeOffset.TryParse(session.S("expires_at"),out var expiry))
            {
                var delay=expiry-DateTimeOffset.Now;
                if(delay>TimeSpan.Zero)await Task.Delay(delay,p.Token);
                if(p==page){info.Children.Clear();end.IsEnabled=false;LineOf(box,"Der Zugriff ist abgelaufen.");}
            }
        },true));return Task.CompletedTask;
    });
}
