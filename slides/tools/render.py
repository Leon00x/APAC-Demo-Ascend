"""Generate a bilingual deck from content/deck.json. No external dependencies."""
from pathlib import Path
import html,json,re,uuid
ROOT=Path(__file__).resolve().parent.parent
D=json.loads((ROOT/'content/deck.json').read_text(encoding='utf-8'))
bilingual=D.get('bilingual',True)
if not isinstance(bilingual,bool):raise ValueError('bilingual must be true or false')
translations={
 '屏蔽页面':'Hide slides',
 '恢复全部':'Restore all',
 '取消':'Cancel',
 '保存':'Save',
 '不演示':'Hidden',
 '勾选不演示的页面，再保存':'Select slides to hide, then save',
 '至少保留一页用于演示':'Keep at least one slide in the presentation',
 '仅当前浏览器生效':'Applies only to this browser',
 '已屏蔽':'Hidden',
 '已保存页面屏蔽设置':'Slide visibility settings saved',
 '浏览器无法保存设置，本次会话仍会生效':'Settings could not be saved in this browser; they still apply to this session',
 '已屏蔽，请在目录中恢复后演示':'Hidden. Restore this slide in the overview to present it',

 '开场':'Opening','演示控制':'Presentation controls','上一页':'Previous slide','下一页':'Next slide',
 '上一页 · ← / Page Up':'Previous slide · ← / Page Up','下一页 · → / 空格':'Next slide · → / Space',
 '打开目录 · G':'Open overview · G','目录':'Overview','目录 · G':'Overview · G','全屏':'Fullscreen',
 '全屏 · F':'Fullscreen · F','退出全屏':'Exit fullscreen','演示章节':'Presentation chapters',
 '切换到英文':'Switch to English','演示目录':'Presentation overview','关闭目录':'Close overview',
 '点击页面直接跳转':'Click a slide to jump','Esc 关闭':'Esc to close',
 '自动演示':'Auto presentation','暂停':'Pause','继续':'Continue','重播':'Replay','完整示意':'Show all',
 '当前浏览器不支持网页全屏，可使用浏览器的全屏功能。':'Use your browser fullscreen mode.',
 '全屏未能开启，可使用浏览器的全屏功能。':'Use your browser fullscreen mode.'
}
def source(value):
 if isinstance(value,dict):
  if set(value)!= {'zh','en'} or not all(isinstance(value[k],str) for k in value): raise ValueError('Bilingual text requires {zh: string, en: string}')
  return value['zh']
 if not isinstance(value,str):raise ValueError('Text requires a string or zh/en object')
 return value

def text(value):return html.escape(source(value),quote=True)

def english_data(name,value,prefix=''):
 if bilingual and isinstance(value,dict):
  return f' data-{name}="{html.escape(prefix+value["en"],quote=True)}"'
 return ''

def tag(name,value,attrs=''):
 zh=text(value)
 return f'<{name}{attrs}{english_data("en-text",value)}>{zh}</{name}>'

def cover_heading(title,icon):
 if not icon:return tag('h1',title)
 image,anchor=icon['image'],icon['before']
 if not re.fullmatch(r'assets/[A-Za-z0-9_-]+\.(png|jpg|jpeg|svg|webp)',image) or not (ROOT/image).is_file():
  raise ValueError('Cover title icon must be an existing local asset')
 if not anchor:raise ValueError('Cover title icon requires a title phrase')
 if isinstance(title,dict):
  parts={lang:value.partition(anchor) for lang,value in title.items()}
  if any(not part[1] for part in parts.values()):
   raise ValueError('Cover title icon phrase must appear in both languages')
  before={lang:part[0] for lang,part in parts.items()}
  after={lang:part[2] for lang,part in parts.items()}
 else:
  before,match,after=title.partition(anchor)
  if not match:raise ValueError('Cover title icon phrase must appear in the title')
 prefix=tag('span',before,' class="cover-title-text"')
 suffix=tag('span',after,' class="cover-title-text"')
 brand=f'<span class="cover-title-brand"><img src="{text(image)}" alt="">{text(anchor)}</span>'
 return f'<h1 class="cover-title-with-icon">{prefix}{brand}{suffix}</h1>'

def items(values,name='span'):return ''.join(tag(name,v) for v in values)
def bounded(values,low,high,label):
 if not low<=len(values)<=high:raise ValueError(f'{label} must contain {low}–{high} items; split dense content into another slide')
 return values

def body(slide):
 kind=slide['type']
 if kind=='cards':
  cards=bounded(slide['cards'],2,4,'cards')
  return '<div class="kit-cards">'+''.join(f'<article class="kit-card"><span class="kit-index">{i+1:02}</span>{tag("h3",c["title"])}{tag("p",c["body"])}</article>' for i,c in enumerate(cards))+'</div>'
 if kind=='metrics':
  metrics=bounded(slide['metrics'],2,4,'metrics')
  return '<div class="kit-metrics">'+''.join(f'<article>{tag("b",c["value"])}{tag("h3",c["label"])}{tag("p",c.get("body",""))}</article>' for c in metrics)+'</div>'
 if kind=='architecture':
  layers=bounded(slide['layers'],3,5,'layers')
  return '<div class="kit-layers">'+''.join('<div class="kit-layer">'+tag('h3',c['label'])+'<div>'+items(bounded(c['items'],1,4,'layer items'))+'</div></div>' for c in layers)+'</div>'
 if kind=='comparison':
  columns=bounded(slide['columns'],2,2,'comparison columns')
  return '<div class="kit-compare">'+''.join('<article>'+tag('span',c.get('kicker',''),' class="kit-index"')+tag('h3',c['title'])+tag('p',c['summary'])+'<ul>'+items(bounded(c['bullets'],1,4,'comparison bullets'),'li')+'</ul></article>' for c in columns)+'</div>'
 if kind=='table':
  headers=bounded(slide['headers'],2,6,'table columns'); rows=bounded(slide['rows'],1,6,'table rows')
  for row in rows:
   if len(row)!=len(headers):raise ValueError('Every table row must match the header count')
  note=tag('div',slide['note'],' class="kit-note"') if slide.get('note') else ''
  return '<table class="kit-table"><thead><tr>'+items(headers,'th')+'</tr></thead><tbody>'+''.join('<tr>'+items(row,'td')+'</tr>' for row in rows)+'</tbody></table>'+note
 if kind=='workflow':
  steps=bounded(slide['steps'],3,5,'workflow steps')
  return '<div class="kit-toolbar"><span data-flow-status>自动演示</span><div><button data-flow-play>暂停</button><button data-flow-replay>重播</button><button data-flow-all>完整示意</button></div></div><div class="kit-flow">'+''.join(f'<article data-flow-step="{i}"><span class="kit-index">{i+1:02}</span>{tag("h3",c["title"])}{tag("p",c["body"])}</article>' for i,c in enumerate(steps))+'</div>'+tag('div',slide.get('result',''),' class="kit-note"')
 if kind=='image':
  path=slide['image']
  if not re.fullmatch(r'assets/[A-Za-z0-9_-]+\.(png|jpg|jpeg|svg|webp)',path):raise ValueError('Image must be a local assets/file.ext')
  if not (ROOT/path).is_file():raise ValueError('Missing image: '+path)
  alt=slide.get('alt','')
  image=f'<img src="{text(path)}" alt="{text(alt)}"{english_data("en-alt",alt)}>'
  return '<div class="kit-image">'+image+'<aside>'+tag('h3',slide['caption'])+tag('p',slide.get('body',''))+'</aside></div>'
 if kind=='custom':
  # The agent owns these local HTML fragments. Keep input strings out of executable code.
  fragment=slide['fragment']
  if not re.fullmatch(r'content/[A-Za-z0-9_-]+\.html',fragment):raise ValueError('Custom fragment must be content/name.html')
  return (ROOT/fragment).read_text(encoding='utf-8')
 raise ValueError('Unknown slide type: '+kind)

if not re.fullmatch(r'[a-z][a-z0-9-]{2,62}',D['id']):raise ValueError('id must be a unique lowercase project slug, 3–63 characters')
if not D.get('slides'):raise ValueError('At least one slide is required')
theme=D.get('theme')
if theme not in (None,'APAC2026'):raise ValueError(f'Unknown deck theme: {theme}')

# Persist generated identities so a page remains the same after rename, reorder or insertion.
assigned_ids=False
seen_ids=set()
for slide in D['slides']:
 if 'id' not in slide:
  slide['id']='slide-'+uuid.uuid4().hex[:12];assigned_ids=True
 slide_id=slide['id']
 if not isinstance(slide_id,str) or not re.fullmatch(r'[a-z][a-z0-9-]{0,62}',slide_id):raise ValueError('Slide id must be a stable lowercase slug')
 if slide_id in seen_ids:raise ValueError('Duplicate slide id: '+slide_id)
 seen_ids.add(slide_id)

chapters=[]
for c in D.get('chapters',[]):
 chapter={'label':source(c['label']),'section':source(c['section'])}
 for name in ('label','section'):
  if bilingual and isinstance(c[name],dict):chapter[name+'En']=c[name]['en']
 chapters.append(chapter)
if len(chapters)>5:raise ValueError('Use at most five navigation chapters')
slides=[]
custom_translations={}
for i,s in enumerate(D['slides']):
 title=s['title']; section=s.get('section','开场'); n=f'{i+1:02}'
 brand=D.get('brandLabel','HUAWEI CLOUD')
 brand_text=tag('span',brand)
 header=f'<header class="slide-header"><img class="brand" src="assets/huawei-logo.png" alt="HUAWEI">{brand_text}</header>'
 if s['type']=='cover':
  landscape=''
  if theme is None:
   backgrounds={'原山景':'assets/mountains.jpg','云山':'assets/yunshan.png','金沙':'assets/jinsha.png'}
   background=s.get('background','原山景')
   if background not in backgrounds:raise ValueError('Unknown cover background: '+background)
   image=backgrounds[background]
   landscape=f'<div class="cover-landscape" style="background-image:linear-gradient(180deg,#f7f9fc 0%,#f7f9fcbd 18%,#f7f9fc00 43%),url(&quot;{image}&quot;)"></div>'
  eyebrow=tag('span',s.get('eyebrow','PRODUCT BRIEFING'))
  subtitle=tag('p',s.get('subtitle',''),' class="cover-subtitle"')
  tagline=tag('p',s.get('tagline','HUAWEI CLOUD'),' class="cover-english"')
  heading=cover_heading(title,s.get('titleIcon'))
  content=header+landscape+f'<div class="cover-copy"><div class="eyebrow"><span class="red-rule"></span>{eyebrow}</div>{heading}{subtitle}<div class="cover-line"></div>{tagline}</div><div class="cover-bottom"><span>PRODUCT BRIEFING</span>{brand_text}</div>'
  cls='cover'
 elif s['type']=='closing':
  thanks=s.get('thanks',{'zh':'','en':'Thank You'})
  vision=s.get('vision',{'zh':'把数字世界带入每个人、每个家庭、\n每个组织，构建万物互联的智能世界。','en':'Bring digital to every person, home and organization\nfor a fully connected, intelligent world.'})
  thanks_zh,vision_zh=source(thanks),source(vision)
  if bilingual and not all(isinstance(value,dict) for value in (thanks,vision)):raise ValueError('Bilingual closing copy requires zh/en objects')
  logo=s.get('logo','assets/huawei-logo.png')
  if not isinstance(logo,str) or not re.fullmatch(r'assets/[A-Za-z0-9_-]+\.(png|jpg|jpeg|svg|webp)',logo) or not (ROOT/logo).is_file():raise ValueError('Closing logo must be an existing local assets/file.ext')
  motion=s.get('motion','fade')
  if motion not in {'fade','none'}:raise ValueError('Closing motion must be fade or none')
  vision_label=f'<div class="closing-vision-label">{text(s["visionLabel"])}</div>' if s.get('visionLabel') else ''
  if bilingual:
   secondary=f'<p lang="zh-CN">{text(thanks_zh)}</p>' if thanks_zh else ''
   greeting=f'<h1 lang="en">{text(thanks["en"])}</h1>{secondary}'
   english_vision=f'<p class="closing-vision-en" lang="en">{text(vision["en"])}</p>'
  else:
   greeting=f'<h1 lang="zh-CN">{text(thanks_zh or "致谢")}</h1>'
   english_vision=''
  logo_alt=s.get('logoAlt','HUAWEI')
  logo_image=f'<img class="closing-logo" src="{text(logo)}" alt="{text(logo_alt)}"{english_data("en-alt",logo_alt)}>'
  content=f'<div class="closing-layout" data-no-translate data-closing-motion="{motion}"><div class="closing-greeting">{greeting}</div><div class="closing-vision">{vision_label}<p class="closing-vision-zh" lang="zh-CN">{text(vision_zh)}</p>{english_vision}{logo_image}</div></div>'
  cls='closing-slide'
 else:
  eyebrow=tag('div',s.get('eyebrow','PRODUCT CAPABILITIES'),' class="eyebrow"')
  subtitle=tag('p',s.get('subtitle',''))
  footer=tag('span',s.get('footer',D.get('footer','HUAWEI CLOUD')))
  content=header+f'<div class="heading">{eyebrow}{tag("h2",title)}{subtitle}</div><div class="kit-body">{body(s)}</div><footer class="slide-footer">{footer}<span>{n}</span></footer>'
  cls='kit-slide'
 if bilingual and s['type']=='custom' and s.get('translations'):
  for zh,en in s['translations'].items():source({'zh':zh,'en':en})
  custom_translations[s['id']]=s['translations']
 title_zh,section_zh=text(title),text(section)
 title_en=english_data('title-en',title)
 if not isinstance(section,dict):
  chapter=next((c for c in chapters if c['section']==section and 'sectionEn' in c),None)
  if chapter:section={'zh':section,'en':chapter['sectionEn']}
 section_en=english_data('section-en',section)
 aria_en=english_data('en-aria-label',title,prefix=f'Slide {i+1}: ')
 slides.append(f'<section class="slide {cls}{" active" if i==0 else ""}" data-slide-id="{s["id"]}" data-title="{title_zh}"{title_en} data-section="{section_zh}"{section_en} aria-label="第 {i+1} 页：{title_zh}"{aria_en}>{content}</section>')

theme_stylesheet='<link rel="stylesheet" href="css/apac2026.css">' if theme=='APAC2026' else ''
shell=(ROOT/'content/shell.html').read_text(encoding='utf-8').replace('{{TITLE}}',text(D['title'])).replace('{{THEME_STYLESHEET}}',theme_stylesheet).replace('{{SLIDES}}','\n'.join(slides))
config={'id':D['id'],'chapters':chapters}
if not bilingual:config['bilingual']=False
if bilingual and isinstance(D['title'],dict):config['titleEn']=D['title']['en']
if custom_translations:config['customTranslations']=custom_translations
(ROOT/'js/config.js').write_text('window.DeckConfig = '+json.dumps(config,ensure_ascii=False)+';\n',encoding='utf-8')
(ROOT/'js/translations.js').write_text('window.DeckEnglish = '+json.dumps(translations,ensure_ascii=False,indent=2)+';\n',encoding='utf-8')
(ROOT/'index.html').write_text(shell,encoding='utf-8')
if assigned_ids:(ROOT/'content/deck.json').write_text(json.dumps(D,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(f'Generated {len(slides)} slides for {D["id"]}')
