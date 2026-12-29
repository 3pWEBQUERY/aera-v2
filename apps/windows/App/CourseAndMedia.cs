using System;
using System.IO;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Net.Http;
using System.Net.Http.Headers;
using Microsoft.Win32;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    void CourseWorkspace(Page p,string path,JObject course)
    {
        var modules=(JArray)course.Rows("modules").DeepClone();
        Section(p,"Lehrplan");var content=Put(p,new StackPanel());
        if(modules.Count==0){LineOf(content,"Erstelle zuerst ein Modul für deine Lektionen.");return;}
        var save=Put(p,Do("Reihenfolge speichern",async()=>
        {
            if(!Confirm("Neue Reihenfolge für alle Module und Lektionen speichern?"))return;
            await Change(path+"/order","PUT",new JObject{["modules"]=EditorData.CourseOrder(modules)});
        },true));save.IsEnabled=false;
        void Move(JArray rows,JToken item,int offset)
        {
            var next=rows.IndexOf(item)+offset;
            if(next<0 || next>=rows.Count)return;
            rows.Remove(item);rows.Insert(next,item);save.IsEnabled=true;Refresh();
        }
        void Refresh()
        {
            content.Children.Clear();
            foreach(var module in modules)
            {
                var box=Card(content);Header(box,module.Title(),module.S("release_at")!=""?DateText(module.S("release_at")):module.N("release_days")>0?"Freigabe nach "+module.S("release_days")+" Tagen":"Sofort verfügbar");
                var row=Put(box,Row());var id=Id(module.S("id"));
                Add(row,Btn("↑",()=>Move(modules,module,-1)),Btn("↓",()=>Move(modules,module,1)));
                Commands(row,"/courses/:id/modules/:id",path+"/modules/"+id,module,true);
                ActionForm(row,"post /courses/:id/lessons",path+"/lessons","Lektion hinzufügen",new JObject{["module_id"]=id},"module_id");
                var lessons=module.Rows("lessons");
                foreach(var lesson in lessons)
                {
                    var line=Put(box,Row());LineOf(line,lesson.Title()+"   ·   "+Label(lesson.S("kind"))+"    ",14,true);
                    Add(line,Btn("↑",()=>Move(lessons,lesson,-1)),Btn("↓",()=>Move(lessons,lesson,1)));
                    if(modules.Count>1)
                    {
                        var target=Pick(line,"Zielmodul",modules.Select(m=>m.Title()),modules.IndexOf(module));
                        Put(line,Btn("Verschieben",()=>
                        {
                            var destination=modules[target.SelectedIndex]!;
                            if(destination==module)return;
                            lessons.Remove(lesson);destination.Rows("lessons").Add(lesson);save.IsEnabled=true;Refresh();
                        }));
                    }
                    Commands(line,"/courses/:id/lessons/:id",path+"/lessons/"+Id(lesson.S("id")),lesson,true);
                }
            }
        }
        Refresh();
    }

    void MediaTools(Page p,Panel host,JToken media)
    {
        if(media.S("id")=="")return;
        var route="/media/"+Id(media.S("id"));
        var actions=Put(host,Row());
        ActionForm(actions,"patch /media/:id",route,"Alternativtext, Kapitel und Vorschau",media);
        if(media.S("kind")!="video")return;
        foreach(var caption in media.Rows("captions"))
            ActionForm(actions,"delete /media/:id/captions/:id",route+"/captions/"+Id(caption.S("id")),"Untertitel entfernen · "+caption.Title(),caption);
        var spec=Forms.Value.Obj("post /media/:id/captions").Obj("body").Rows("children");
        var languages=spec.First(x=>x.S("key")=="language").Rows("values").Select(x=>x.S()).ToArray();
        var choice=Pick(actions,"Untertitelsprache",languages,Math.Max(0,Array.IndexOf(languages,"de")));
        var label=Input(host,"Name der Untertitel","Deutsch",1,50);
        Put(host,Do("WebVTT-Datei auswählen",async()=>
        {
            var dialog=new OpenFileDialog{Title="Untertitel",Filter="WebVTT (*.vtt)|*.vtt"};
            if(dialog.ShowDialog(this)!=true)return;
            var file=new FileInfo(dialog.FileName);
            if(file.Length<1 || file.Length>1048576 || !File.ReadAllText(file.FullName).StartsWith("WEBVTT",StringComparison.Ordinal) || label.Text.Trim()=="")
                throw new InvalidDataException("Wähle eine WebVTT-Datei bis 1 MB und gib einen Namen ein.");
            if(!Confirm("Untertitel hochladen? Vorhandene Untertitel in dieser Sprache werden ersetzt."))return;
            var ticket=await api.Send(route+"/captions","POST",new{language=languages[choice.SelectedIndex],label=label.Text.Trim(),size_bytes=file.Length},p.Token);
            if(ticket.S("method")!="PUT")throw new InvalidDataException("Die Upload-Adresse ist ungültig.");
            using var clean=Api.Client();using var payload=new StreamContent(file.OpenRead());
            payload.Headers.ContentType=new MediaTypeHeaderValue("text/vtt");payload.Headers.ContentLength=file.Length;
            using var response=await clean.PutAsync(Secure(ticket.S("upload_url")),payload,p.Token);
            response.EnsureSuccessStatusCode();Reload();
        }));
    }

    void ShipmentTools(Page p,Panel bar,JObject row)
    {
        var parcel=row.Obj("details");var address=parcel.Obj("address");
        string Destination()=>string.Join("\n",new[]{address.S("name"),address.S("street"),address.S("zip")+" "+address.S("city"),address.S("country")});
        void Print(bool label)
        {
            var dialog=new PrintDialog();if(dialog.ShowDialog()!=true)return;
            var doc=new FlowDocument{PagePadding=new Thickness(35),FontSize=15,ColumnWidth=double.PositiveInfinity,PageWidth=dialog.PrintableAreaWidth,PageHeight=dialog.PrintableAreaHeight};
            void Text(string value,int size=15)=>doc.Blocks.Add(new Paragraph(new Run(value)){FontSize=size});
            if(!label)Text("Lieferschein   ·   "+DateText(row.S("created")),22);
            Text(Destination(),19);
            if(!label)
            {
                Text("Bestellung "+row.S("id"));
                foreach(var line in parcel.Rows("lines"))
                {
                    Text(line.S("qty")+" × "+line.S("name")+"   "+line.S("label")+"   "+line.S("sku"),17);
                    foreach(var answer in line.Rows("answers"))if(!answer.Flag("image"))Text(answer.S("label")+"   "+answer.S("value"));
                }
                Text(parcel.S("note"));Text(parcel.S("returns"));
            }
            dialog.PrintDocument(((IDocumentPaginatorSource)doc).DocumentPaginator,label?"Adresse":"Lieferschein");
        }
        Add(bar,Btn("Lieferschein drucken",()=>Print(false)),Btn("Adressetikett",()=>Print(true)),Btn("Adresse kopieren",()=>Clipboard.SetText(Destination())));
        if(row.S("payment") is {Length:>0} payment)
            ActionForm(bar,"post /payments/:id/refund","/payments/"+Id(payment)+"/refund","Erstattung",row);
        if(row.S("tracking_url")!="")Put(bar,Btn("Trackinglink kopieren",()=>Clipboard.SetText(Secure(row.S("tracking_url")).AbsoluteUri)));
        foreach(var answer in parcel.Rows("lines").SelectMany(x=>x.Rows("answers")).Where(x=>x.Flag("image")))
            if(Guid.TryParse(answer.S("value"),out _))Photo(p,Card(p),"/v1/images/"+Id(answer.S("value"))+"/display",190);
    }
}
