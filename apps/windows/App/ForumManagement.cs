using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Windows.Controls;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    void Moderator(string root,string part="queue",string state="pending",string channel="",string cursor="")=>Go("Moderationszentrale",async p=>
    {
        Header(p,"Moderationszentrale");var nav=Put(p,Row());
        foreach(var tab in new[]{("queue","Warteschlange"),("bans","Sperren"),("moderators","Moderationsteam"),("word-filters","Wortfilter"),("log","Verlauf")})
            Put(nav,Btn(tab.Item2,()=>Moderator(root,tab.Item1),part==tab.Item1));
        var path=root+"/"+part;var request=Param(path,"cursor",cursor);
        if(part=="queue")
        {
            var options=Put(p,Row());
            foreach(var choice in new[]{("pending","Ausstehend"),("reported","Gemeldet"),("removed","Entfernt")})
                Put(options,Btn(choice.Item2,()=>Moderator(root,part,choice.Item1,channel),state==choice.Item1));
            foreach(var choice in new[]{("","Alle"),("forum","Foren"),("chat","Chats")})
                Put(options,Btn(choice.Item2,()=>Moderator(root,part,state,choice.Item1),channel==choice.Item1));
            request=Param(Param(request,"status",state),"channel",channel);
        }
        var data=await Get(p,request);var bar=Put(p,Row());
        if(part=="word-filters")ActionForm(bar,"put /creators/:id/moderation/word-filters",path,"Wortfilter bearbeiten",data);
        if(part=="bans")ActionForm(bar,"post /creators/:id/moderation/bans",path,"Sperre erteilen",new JObject());
        var checkedRows=new HashSet<JToken>();
        if(part=="queue" && data.Rows().Count>0)
        {
            var reason=Input(p,"Begründung für die Auswahl","",2,500);
            void Decide(string action,string caption)=>Put(bar,Do(caption,async()=>
            {
                if(checkedRows.Count is <1 or >50)throw new InvalidDataException("Wähle 1 bis 50 Einträge aus.");
                var payload=JObject.FromObject(new{action,thread_ids=checkedRows.Where(x=>x.S("type")=="thread").Select(x=>x.S("id")),comment_ids=checkedRows.Where(x=>x.S("type")=="comment").Select(x=>x.S("id"))});
                if(reason.Text.Trim()!="")payload["reason"]=reason.Text.Trim();
                else if(action=="remove")throw new InvalidDataException("Ergänze die Begründung.");
                if(Confirm(caption+"? Betroffene Einträge   ·   "+checkedRows.Count))await Change(root+"/decisions","POST",payload);
            }));
            Decide("approve","Auswahl freigeben");Decide("remove","Auswahl entfernen");
        }
        if(data.Rows().Count==0)LineOf(p,"Keine Einträge.");
        foreach(var row in data.Rows())
        {
            var box=Card(p);var actions=Put(box,Row());
            if(part=="queue")
            {
                var mark=Check(actions,row.Obj("thread").Title()+"   ·   "+row.Obj("author").Title());
                mark.Checked+=(_,_)=>checkedRows.Add(row);mark.Unchecked+=(_,_)=>checkedRows.Remove(row);
                var author=row.Obj("author");
                if(author.S("user_id")!="")Put(actions,Btn("Community-Rechte",()=>MemberRights(root,author.S("user_id"),author.Title())));
            }
            if(part=="bans")ActionForm(actions,"delete /creators/:id/moderation/bans/:id",path+"/"+Id(row.S("id")),"Sperre aufheben",row);
            if(part=="moderators" && user?["team"] is not JObject)
                ActionForm(actions,"put /creators/:id/moderation/moderators/:id",path+"/"+Id(row.S("user_id")),"Moderationsrecht entziehen",new JObject{["moderator"]=false,["name"]=row.Title()},"moderator");
            Describe(box,row);
        }
        if(data.S("next_cursor")!="")Put(p,Btn("Weitere laden",()=>Moderator(root,part,state,channel,data.S("next_cursor"))));
    });

    void MemberRights(string root,string id,string name)=>Go("Community-Rechte",async p=>
    {
        var box=Card(p);Header(box,name);var bar=Put(box,Row());
        var seed=new JObject{["user_id"]=Id(id),["name"]=name};
        ActionForm(bar,"post /creators/:id/moderation/bans",root+"/bans","Sperre oder Stummschaltung",seed,"user_id");
        if(user?["team"] is JObject)return;
        var members=await Get(p,root+"/moderators");var moderator=members.Rows().Any(x=>x.S("user_id")==id);
        seed["moderator"]=!moderator;
        ActionForm(bar,"put /creators/:id/moderation/moderators/:id",root+"/moderators/"+Id(id),moderator?"Moderationsrecht entziehen":"Moderationsrecht erteilen",seed,"moderator");
    });

    void ForumMembers(JObject forum,string query="")=>Go("Mitglieder und Abzeichen",async p=>
    {
        var prefix="/forums/"+Id(forum.S("id"))+"/members";var me=await Get(p,"/creators/me");
        var filter=Input(p,"Name",query,1,80);Put(p,Btn("Suchen",()=>ForumMembers(forum,filter.Text)));
        var members=await Get(p,Param(prefix,"query",query));
        var flairs=forum.Rows("flairs").Where(x=>x.S("kind")=="member").ToList();
        foreach(var member in members.Rows())
        {
            var box=Card(p);Header(box,member.Title(),Label(member.S("role")));
            var row=Put(box,Row());var id=Id(member.S("user_id"));
            if(member.S("role")!="creator")Put(row,Btn("Community-Rechte",()=>MemberRights("/creators/"+Id(me.S("handle"))+"/moderation",id,member.Title())));
            if(!CanEdit("put /forums/:id/members/:id/flair",prefix))continue;
            var picker=Pick(row,"Abzeichen",new[]{"Kein Abzeichen"}.Concat(flairs.Select(x=>x.Title())),1+flairs.FindIndex(x=>x.S("id")==member.Obj("flair").S("id")));
            Put(row,Do("Zuordnen",async()=>
            {
                if(Confirm("Abzeichen für "+member.Title()+" ändern?"))await Change(prefix+"/"+id+"/flair","PUT",new{flair_id=picker.SelectedIndex==0?null:flairs[picker.SelectedIndex-1].S("id")});
            }));
        }
    });

    void ForumWiki(JObject forum)=>Go("Wiki und Versionen",async p=>
    {
        var me=await Get(p,"/creators/me");var route="/forums/"+Id(forum.S("id"))+"/wiki";
        var data=await Get(p,"/creators/"+Id(me.S("handle"))+"/forums/"+Id(forum.S("slug"))+"/wiki");
        var current=data.Obj("wiki");current["revision"]??=0;
        Header(p,forum.Title(),"Version "+current.S("revision"));
        ActionForm(p,"put /forums/:id/wiki",route,"Wiki bearbeiten",current);
        if(current.Rows("blocks").Count>0)Preview(p,p,current,"put /forums/:id/wiki");
        var archive=await Get(p,route+"/revisions");Section(p,"Frühere Versionen");
        foreach(var item in archive.Rows())
        {
            Put(p,Do("Version "+item.S("revision")+"   ·   "+item.S("author")+"   ·   "+DateText(item.S("created_at")),async()=>
            {
                var old=await Get(p,route+"/revisions/"+Id(item.S("revision")));
                old["revision"]=current.N("revision");
                Workshop("Als neue Version übernehmen","put /forums/:id/wiki",route,old);
            }));
        }
    });
}
