using System;
using System.IO;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Globalization;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    static string EntryTitle(string group, JToken? item)
    {
        var caption = item.Obj("content").FirstText("title","text","question");
        var kind = Label(item.FirstText("kind","model","type"));
        if (caption == "") caption = item.FirstText("title","name","question","label","text","country","network","file_name");
        if (caption == "") caption = item.Obj("media").Title();
        if (caption == "") caption = item.Money();
        if (caption == "" && !Guid.TryParse(item.S(), out _)) caption = item.S();
        if (caption.Length > 62) caption = caption.Substring(0,59) + "…";
        return (kind == "" ? group : kind) + (caption == "" ? "" : "   ·   " + caption.Replace("\n"," ").Replace("\r"," "));
    }

    static Func<JToken?> OptionChecks(Panel host, JToken spec, JToken? value)
    {
        var key = spec.S("key"); Section(host, Label(key));
        var row = Put(host, Row());
        var entries = spec.Obj("item").Rows("values").Select(option =>
            (option, button: Check(row, Label(option.S()), value is JArray current && current.Any(x => JToken.DeepEquals(x,option))))).ToList();
        return () =>
        {
            var selected = new JArray(entries.Where(x => x.button.IsChecked == true).Select(x => x.option));
            if (selected.Count < spec.N("minItems")) throw new InvalidDataException("Wähle „" + Label(key) + "“ aus.");
            return selected;
        };
    }

    void ResourcePicker(Page p, Panel host, TextBox output, string route)
    {
        var pane = Put(host, new StackPanel()); string cursor = "";
        var rows = new System.Collections.Generic.List<JToken>();
        var chooser = Put(pane, new StackPanel());
        var load = Put(pane, Do("Aus Liste wählen …", async () =>
        {
            var result = await Get(p, Param(route,"cursor",cursor));
            rows.AddRange(result.Rows()); cursor = result.S("next_cursor");
            chooser.Children.Clear();
            var filter = Input(chooser,"Suche in der Auswahl");
            var list = Put(chooser,new StackPanel());
            void Show()
            {
                list.Children.Clear();
                foreach(var item in rows.Where(x=>Matches(x.Title()+" "+x.S("handle"),filter.Text)).Take(25))
                    Put(list, Btn(item.Title(),()=> { output.Text = item.S("id"); chooser.Children.Clear(); }));
                if (list.Children.Count == 0) LineOf(list,"Keine Treffer.",13,false,Muted);
            }
            filter.TextChanged += (_,_) => Show(); Show();
            if(cursor=="") rows.Clear();
        }));
        load.Click += (_,_) => load.Content = "Auswahl laden";
    }

    void DateControl(Panel host, TextBox input, bool withTime)
    {
        var row = Put(host, Row());
        var value = DateTimeOffset.TryParse(input.Text, out var current) ? current.LocalDateTime : DateTime.Now.AddHours(1);
        var day = Put(row, new DatePicker { SelectedDate = value.Date, MinWidth = 145, Margin = new Thickness(0,4,8,6) });
        var hour = withTime ? Input(row,"",value.ToString("HH:mm"),1,5) : null;
        if(hour != null) hour.Width = 82;
        Put(row, Btn("Datum übernehmen",()=>
        {
            if (day.SelectedDate is not DateTime date) throw new InvalidDataException("Wähle ein Datum.");
            if(!withTime) {input.Text = date.ToString("yyyy-MM-dd",CultureInfo.InvariantCulture);return;}
            if(!DateTime.TryParseExact(hour!.Text,"HH:mm",CultureInfo.InvariantCulture,DateTimeStyles.None,out var time))
                throw new InvalidDataException("Gib die Uhrzeit als Stunde und Minute ein.");
            var local = date.Date.Add(time.TimeOfDay);
            if(TimeZoneInfo.Local.IsInvalidTime(local)) throw new InvalidDataException("Diese Uhrzeit entfällt bei der Zeitumstellung.");
            input.Text = new DateTimeOffset(local).ToString("yyyy-MM-dd'T'HH:mm:sszzz",CultureInfo.InvariantCulture);
        }));
    }

    static bool IsHex(string text) => Regex.IsMatch(text, @"^#[0-9a-fA-F]{6}$");
    void Swatches(Panel host, TextBox input)
    {
        var row = Put(host,Row());
        var chip = Put(row,new Border { Width=38, Height=32, CornerRadius=new CornerRadius(8), Margin=new Thickness(0,0,10,4) });
        void Refresh() => chip.Background = IsHex(input.Text) ? new SolidColorBrush((Color)ColorConverter.ConvertFromString(input.Text)) : Brushes.Transparent;
        Refresh(); input.TextChanged += (_,_)=>Refresh();
        foreach(var hex in new[]{"#111827","#ffffff","#3057ee","#7137d7","#b62d79","#d23643","#e98120","#1a835e","#0d6372"})
        {
            var button=Btn(hex,()=> input.Text=hex);button.Content="";button.ToolTip=hex;
            button.Width=32;button.MinWidth=0;button.Height=32;button.Padding=new Thickness(0);
            button.Background=new SolidColorBrush((Color)ColorConverter.ConvertFromString(hex));Put(row,button);
        }
    }

    Func<JToken?> RichText(Page p, Panel host, JToken spec, JToken? value, string route)
    {
        var other=(JObject)spec.DeepClone();
        var children=other.Rows("children");var textSpec=children.First(x=>x.S("key")=="text");
        var styleSpec=children.First(x=>x.S("key")=="styles");
        textSpec.Remove();styleSpec.Remove();
        var options = Field(p,host,other,value,route);
        var toolbar = Put(host,Row());
        var input=Input(host,"",value.S("text"),4,textSpec.N("maxLength")>0?textSpec.N("maxLength"):50000);
        var styles=(JArray)value.Rows("styles").DeepClone();
        var link=Input(host,"Link für die markierte Stelle","",1,2048);
        var summary=Put(host,new StackPanel());
        string Text() => input.Text.Replace("\r\n","\n");
        var before=Text();
        void RenderStyles()
        {
            summary.Children.Clear();
            foreach(var style in styles)
            {
                var from=style.N("from");var to=style.N("to");
                if(from<0 || to>before.Length || to<=from)continue;
                var row=Put(summary,Row());
                LineOf(row, Label(style.S("type"))+"   ·   "+before.Substring(from,Math.Min(45,to-from))+"  ",13,true,Blue);
                Put(row,Btn("Entfernen",()=>{style.Remove();RenderStyles();}));
            }
        }
        input.TextChanged += (_,_)=>{
            var after=Text();
            EditorData.AdjustStyles(styles,before,after);before=after;RenderStyles();
        };
        RenderStyles();
        foreach(var choice in styleSpec.Obj("item").Rows("choices"))
        {
            var kind=choice.S("kind");
            if(kind=="mention")continue;
            Put(toolbar,Btn(Label(kind),()=>
            {
                int start=input.Text.Substring(0,input.SelectionStart).Replace("\r\n","\n").Length;
                int end=start+input.SelectedText.Replace("\r\n","\n").Length;
                if(start==end)throw new InvalidDataException("Markiere zuerst eine Textstelle.");
                var style=JObject.FromObject(new {type=kind,from=start,to=end});
                if(kind=="link")style["href"]=Secure(link.Text.Trim()).AbsoluteUri;
                if(!styles.Any(x=>JToken.DeepEquals(x,style))) styles.Add(style);
                RenderStyles();
            }));
        }
        return () =>
        {
            var result=(JObject)options()!;
            if(Text().Length<textSpec.N("minLength"))throw new InvalidDataException("Ergänze den Text im Block.");
            if(styleSpec.N("maxItems")>0 && styles.Count>styleSpec.N("maxItems"))throw new InvalidDataException("Zu viele Formatierungen.");
            result["text"]=Text();
            if(styles.Count>0) result["styles"]=styles.DeepClone();
            return result;
        };
    }
}
