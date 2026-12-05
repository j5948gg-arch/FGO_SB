import re
import json,base64,io,os,random,numpy as np,cv2
from scipy import ndimage as ndi
from openpyxl import load_workbook
from PIL import Image
BASE=os.path.dirname(os.path.abspath(__file__))
R=os.path.join(BASE,'..','FGO')   # 素材資料夾：FGO.xlsx、各卡池圖片、屬性圖標
wb=load_workbook(R+'/FGO.xlsx',read_only=True)
def rows(ws): return [r for r in list(ws.iter_rows(values_only=True))[1:] if r and r[0]]
TM={}
_hd=[c.value for c in next(wb['技能表'].iter_rows(min_row=1,max_row=1))]
NEWSK=len(_hd)>2 and _hd[2]=='CD'   # 新版技能表：名稱、敘述、CD、觸發時機
def sname(x): return str(int(x)) if isinstance(x,(int,float)) and float(x)==int(x) else str(x).strip()   # 技能名稱若是純數字(例：922)，Excel 會存成 922.0，統一轉成 '922'
SKILLS={sname(r[0]):{'desc':r[1],'t':(r[3] if NEWSK else r[2]),'cd':(int(r[2]) if isinstance(r[2],(int,float)) else 3) if NEWSK else 3} for r in rows(wb['技能表']) if r[1] and not str(r[1]).startswith('(待填寫')}
if '寶具' in wb.sheetnames:   # 寶具獨立成「寶具」工作表（名稱、敘述、使用角色、觸發時機、備註）；敘述空白或「(待填寫」的寶具略過
    for r in rows(wb['寶具']):
        if r[1] and not str(r[1]).startswith('(待填寫'):SKILLS[sname(r[0])]={'desc':r[1],'t':(r[3] or None),'cd':3}
PASS={}   # 天生技（被動）：名稱 -> 效果敘述 + S/A/B/C 數值
if '天生技' in wb.sheetnames:
    for r in rows(wb['天生技']):PASS[r[0]]={'d':r[1],'v':{'S':r[2],'A':r[3],'B':r[4],'C':r[5]}}
DAYS={'夜勤病棟':1,'狂賭之淵':2,'碧藍之海':3,'四季流轉':4,'甜夢寢姬':5}   # 卡池固定開放星期（0=週日、1=週一…6=週六）；沒列出的卡池＝全時段開放（可在 Excel「卡池開放日」工作表修改）
DOMS={}   # 每月固定日開放：卡池 -> 日期（1~31），例如「每個月的11號」
if '卡池開放日' in wb.sheetnames:
    DAYS={}
    for _r in rows(wb['卡池開放日']):
        _raw=str(_r[1] or '').strip()
        _mm=re.search(r'每\s*個?\s*月.*?(\d{1,2})\s*[號号日]',_raw)   # 「每個月的11號」「每月13日」＝每月固定日期開放
        if _mm:
            DOMS[str(_r[0]).strip()]=int(_mm.group(1));continue
        _d=_raw.replace('週','').replace('周','').replace('星期','')
        _m={'日':0,'天':0,'0':0,'一':1,'1':1,'二':2,'2':2,'三':3,'3':3,'四':4,'4':4,'五':5,'5':5,'六':6,'6':6}
        if _d in _m:DAYS[str(_r[0]).strip()]=_m[_d]   # 星期欄留空或寫「全時段」＝每天開放
DEF=([1100,19000],[1200,21000])
NEW_SKILLS={'肥宅快樂水':('回復自身30%最大生命，獲得20%攻擊力提升(3回合)。','立刻'),'身分不明':('賦予所有敵人[防禦下降]10%(2回合)，自身獲得15np。','回合開始'),'老人的嘮叨':('每個敵人50%機率陷入[暈眩]狀態(1回合)。','立刻'),'多給你一匙':('全體隊友回復15%最大生命。','回合結束'),'龍息':('對敵方全體造成150%攻擊力的傷害。','立刻'),'雙面魅力':('全體隊友獲得10np，自身獲得20%傷害減免(3回合)。','回合開始')}
NEW_NP={'北承蓮太郎':'肥宅快樂水','神秘人':'身分不明','怪老頭':'老人的嘮叨','食堂阿姨':'多給你一匙','龍':'龍息','薇薇安':'雙面魅力'}
for k,(d_,t_) in NEW_SKILLS.items():
    SKILLS.setdefault(k,{'desc':d_,'t':t_})
BOSSES=[{'name':'那個女人','attr':'憤怒','stars':4,'hp':150000,'atk':1200,'atkr':.9,'np':'暗無天日','npr':3.0,'cycle':3,'freq':3,'desc':'群體攻擊：每名我方角色承受90%傷害','unlock':'暗無天日','dropChar':'那個女人','pc':.05,'item':'克蘇魯之鑰','pi':.01,'letter':1}]
if '魔王關' in wb.sheetnames:
    _f=lambda v:float(str(v).strip('%'))/(100 if '%' in str(v) else 1)
    BOSSES=[{'name':r[0],'attr':r[1],'stars':int(r[2]),'hp':int(r[3]),'atk':int(r[4]),'atkr':_f(r[5]),'np':r[6] or '寶具','npr':_f(r[7]),'cycle':int(r[8]),'desc':r[9] or '','unlock':r[10] or '','dropChar':r[11] or '','pc':_f(r[12] or 0),'item':r[13] or '','pi':_f(r[14] or 0),'freq':int(r[15] or 3),'letter':(int(r[16]) if len(r)>16 and r[16] else 0),'need':(str(r[17]).strip() if len(r)>17 and r[17] else '')} for r in rows(wb['魔王關']) if r[0]]
SPD={}   # 速度表：(卡池, 角色名稱) -> 速度；沒填的角色用 90~120 隨機（PVP 排列出手順序用，PVE 不使用）
if '速度表' in wb.sheetnames:
    for r in rows(wb['速度表']):
        if r[1] is not None and r[2] is not None:SPD[(str(r[0]).strip(),str(r[1]).strip())]=int(float(r[2]))
SHOP={'mat':{'cost':1000,'qty':10},'pool':{'name':'幽冥煞星','cost':100},'pick5':{'cost':10},'skin':{'cost':200},'tkskin':{'cost':100}}
_pl=[]
if '商店' in wb.sheetnames:
    for r in rows(wb['商店']):
        if r[0]=='金素材兌換':SHOP['mat']={'cost':int(r[2]),'qty':int(r[3])}
        elif r[0]=='卡池開啟':_pl.append({'name':str(r[3]),'cost':int(r[2])})   # 可以有很多列：每一列是一個可用金方塊開啟的卡池
        elif r[0]=='隨機刻印' or (r[0] is None and len(r)>4 and str(r[4]).strip()=='隨機刻印'):SHOP['seal']={'cost':int(r[2])}   # 榮譽兌換隨機刻印（項目欄留空也可，說明欄寫「隨機刻印」）
        elif r[0]=='咖啡':SHOP.setdefault('coffee',[]).append({'cur':{'綠方塊':'green','金方塊':'gold','白方塊':'white','魔法石':'stone','鑽石':'diamond','榮譽':'honor','皮膚券':'ticket'}.get(str(r[1]).strip(),'green'),'cost':int(r[2]),'limit':int(r[3] or 1)})   # 咖啡：貨幣／價格／每週兌換上限
        elif r[0]=='自選五星':SHOP['pick5']={'cost':int(r[2])}
        elif str(r[0]).startswith('造型'):SHOP['skin']={'cost':int(r[2])}   # 商城造型（金方塊）
        elif str(r[0]).startswith('皮膚券'):SHOP['tkskin']={'cost':int(r[2])}   # 皮膚券商店造型（皮膚券）
if _pl:SHOP['pools']=_pl;SHOP['pool']=_pl[0]   # SHOP.pool＝第一個（舊程式相容）
else:SHOP['pools']=[SHOP['pool']]
# 去背流程（純白／純黑背景）：
#  1) 從圖片邊界找出背景（連通的純白／純黑區），再把被髮絲、手臂圍住的「背景小洞」也算背景（條件：面積小、很窄、偏白、離外側背景近；白衣、銀髮、眼白不符合）
#  2) 邊緣帶（輪廓內外各數像素）用「背景色與鄰近內部顏色的混合比例」估算半透明度（anti-aliasing 還原），不再是單純縮一圈再模糊
#  3) 半透明邊緣像素的顏色改用鄰近內部顏色，所以不會殘留白邊／黑邊
#  可調：band（內縮像素）、dil（外擴像素）、minv（前景與背景色差太小時退回平滑遮罩）、lo/hi（半透明度的拉伸範圍）
def autocut(im,band=3,dil=2,minv=40,lo=.12,hi=.88,dbg=False):
    im=im.convert('RGBA');a0=np.array(im)
    if a0[:,:,3].min()<250 and (a0[:,:,3]<10).mean()>.05: return im,False
    rgb=a0[:,:,:3];edge=np.r_[rgb[0],rgb[-1],rgb[:,0],rgb[:,-1]]
    W=np.median(edge,axis=0);white=W.mean()>200
    # --- 1) 硬遮罩：沿用原本的背景判定（純白／純黑，從邊界連通） ---
    if white:
        mn=rgb.min(2).astype(int);sp=(rgb.max(2).astype(int)-mn)
        dark=(mn>=222)&(sp<=14)
    else: dark=rgb.max(2)<=12
    lab,k=ndi.label(dark);sizes=ndi.sum(dark,lab,range(1,k+1))
    border=set(np.unique(np.r_[lab[0],lab[-1],lab[:,0],lab[:,-1]]))-{0}
    bg=np.isin(lab,list(border))
    for i,s in enumerate(sizes,1):
        if i not in border and s>(250 if white else 1500) and (not white or np.median(rgb[lab==i].min(1))>=250): bg|=lab==i
    # 被髮絲／手臂圍住的背景小洞（面積小、很窄、偏白、離外側背景很近）也算背景；白衣、銀髮、眼白等角色本身的白色不符合這些條件
    if white:
        mn2=rgb.min(2).astype(int);sp2=rgb.max(2).astype(int)-mn2
        cand=(mn2>=228)&(sp2<=16)&~bg
        lb,kb=ndi.label(cand)
        if kb:
            ii=np.arange(1,kb+1);dist_out=ndi.distance_transform_edt(~bg)
            sz_=ndi.sum(cand,lb,ii);rad_=ndi.maximum(ndi.distance_transform_edt(cand),lb,ii)
            dmin_=ndi.minimum(dist_out,lb,ii);med_=ndi.median(mn2,lb,ii)
            ok=(sz_<=1500)&(rad_<=7.5)&(dmin_<=10)&(med_>=232)
            if ok.any():bg|=np.isin(lb,ii[ok])
    fg=(~bg)
    # 去掉孤立的小碎點（保留細線條）
    fgu=fg.astype(np.uint8)
    lab2,k2=ndi.label(fgu,structure=np.ones((3,3)));sz=ndi.sum(fgu,lab2,range(1,k2+1))
    keep=np.zeros(k2+1,bool);keep[1:]=sz>=max(60,fg.sum()*0.0005);fg=keep[lab2]
    fgu=fg.astype(np.uint8)
    # --- 2) 邊緣帶：核心＝內縮 band 像素；邊緣帶＝核心外～外擴 dil 像素 ---
    ker=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(3,3))
    inner=cv2.erode(fgu,ker,iterations=band)>0
    outer=cv2.dilate(fgu,ker,iterations=dil)>0
    bandm=outer&~inner
    idx=ndi.distance_transform_edt(~inner,return_distances=False,return_indices=True)
    P=rgb.astype(np.float32);F=P[idx[0],idx[1]]
    v=W.astype(np.float32)-F;u=W.astype(np.float32)-P
    vv=(v*v).sum(2);uv=(u*v).sum(2)
    a=np.clip(uv/np.maximum(vv,1),0,1)
    soft=cv2.GaussianBlur(fgu.astype(np.float32),(0,0),1.0)   # 前景與背景幾乎同色（例如白衣服）時退回平滑遮罩
    a=np.where(vv>minv*minv,a,soft)
    a=np.clip((a-lo)/(hi-lo),0,1)
    alpha=np.where(bandm,a,fgu.astype(np.float32))
    alpha=np.where(outer,alpha,0)
    # --- 3) 顏色去污染：半透明的邊緣像素改用鄰近內部顏色，不留白邊 ---
    repl=bandm&(alpha<.999)
    out=np.where(repl[...,None],F,P)
    res=np.dstack([np.clip(out,0,255).astype(np.uint8),(alpha*255).astype(np.uint8)])
    return Image.fromarray(res,'RGBA'),True
def tight(im,pad=.03,ar=2/3):
    # 裁掉透明邊：原圖若是寬畫布（例如 1129x928，人物只佔中間一小塊），直接縮成 300x450 會讓人物只剩一小塊像素而變糊
    if im.mode!='RGBA':im=im.convert('RGBA')
    ys,xs=np.where(np.array(im.split()[3])>24)
    if len(xs)==0:return im
    x0,x1,y0,y1=xs.min(),xs.max()+1,ys.min(),ys.max()+1
    mx,my=int((x1-x0)*pad),int((y1-y0)*pad)
    im=im.crop((max(0,x0-mx),max(0,y0-my),min(im.width,x1+mx),min(im.height,y1+my)))
    if im.width/im.height<ar:   # 太窄的人物補透明邊到 2:3，避免卡面用 cover 顯示時被裁掉腳
        c=Image.new('RGBA',(int(round(im.height*ar)),im.height),(0,0,0,0));c.paste(im,((c.width-im.width)//2,0));im=c
    return im
IMGMAX=(400,600);IMGQ=80   # 卡面最大尺寸與 WebP 品質
cards=[];IMG=[];ALT=[];missing=[];cutlog=[]
def add(d,r,tag,ex=None):
    ex=ex or {};name=str(r[0]).strip();stars=str(r[1]).count('★');p=None
    for dd in (d if isinstance(d,list) else [d]):
        for ext in('png','jpg','jpeg','webp'):
            q=f'{R}/{dd}/{name}.{ext}'
            if os.path.exists(q):p=q
    d=d[0] if isinstance(d,list) else d
    cut=False
    if p:im,cut=autocut(Image.open(p))
    else:
        im=Image.new('RGBA',(400,600),(0,0,0,0));from PIL import ImageDraw;dr=ImageDraw.Draw(im);c=(120,128,150,255)
        dr.ellipse((140,90,260,210),fill=c);dr.rounded_rectangle((80,230,320,600),radius=70,fill=c);missing.append((d,name))
    if cut:cutlog.append((d,name))
    if p:im=tight(im)
    im.thumbnail(IMGMAX,Image.LANCZOS);b=io.BytesIO();im.save(b,'WEBP',quality=IMGQ)
    sp=lambda s,k:[int(x) for x in str(s).split('/')] if s else DEF[k]
    G=lambda i:r[i] if len(r)>i else None
    alt={}
    cards.append({'name':name,'star':stars,'attr':r[2],'atk':sp(G(3),0),'hp':sp(G(4),1),'alt':alt,'traits':G(5) or '','pool':tag,'deck':G(6),'x1':G(7),'x2':G(8),'np':(G(9) or '').strip('[]') or None,'desc':G(10) or '','spd':ex.get('spd') or SPD.get((d,name)) or random.randint(90,120),'gender':ex.get('gender') or '','ps':ex.get('ps'),'rn':ex.get('rn') or ''})
    IMG.append('data:image/webp;base64,'+base64.b64encode(b.getvalue()).decode())
    return len(cards)-1
_h=[c.value for c in next(wb['常駐池'].iter_rows(min_row=1,max_row=1))]
NEWFMT=_h[0]=='編號'
import re
def conv(r):   # 新版常駐池工作表：編號、名稱、星級、屬性、卡池、攻擊力、生命力、特性、性別、速度、配牌、Extra1、Extra2、寶具、天生技、簡介
    ps=[]   # 天生技可以有多個，例如 [理性C]、[嗜血B]、[天生媚骨A]
    for tok in re.findall(r'\[([^\]]+)\]',str(r[14] or '')):
        m=re.match(r'^(.+?)([SABC])$',tok.strip())
        if m and m.group(1) in PASS:ps.append({'n':m.group(1),'t':m.group(2),'v':PASS[m.group(1)]['v'].get(m.group(2)),'d':PASS[m.group(1)]['d']})
    return (r[1],r[2],r[3],r[5],r[6],r[7],r[10],r[11],r[12],r[13],r[15]),{'spd':int(r[9]) if r[9] else None,'gender':r[8],'ps':ps or None,'no':float(r[0])},str(r[4]).strip()
def folders(label,hidden=False):
    f=[label,label.replace('休閑','悠閒'),label.replace('悠閒','休閑')]
    if label=='日常休閑':f.append('白方池')
    if hidden:f.append('魔王關')
    return f
if NEWFMT:
    _HASRN='角色本名' in _h   # 「角色本名」欄（不顯示給玩家，只供圖鑑搜尋）：插在「角色名稱」後面，其餘欄位順序不變
    def conv2(r):
        r=list(r);rn=None
        if _HASRN:rn=r[2];r=r[:2]+r[3:]
        a,ex,lab=conv(r);ex['rn']=(str(rn).strip() if rn else '');return a,ex,lab
    allrows=[conv2(r) for r in list(wb['常駐池'].iter_rows(values_only=True))[1:] if r and r[1]]
    _blank=[a[0] for a,ex,lab in allrows if lab in('None','')]
    if _blank:print('警告：卡池欄空白的角色（暫不放進任何卡池）：',_blank)
    allrows=[t for t in allrows if t[2] not in('None','')]
    allrows.sort(key=lambda t:t[1]['no'])   # 依「編號」排序：角色ID順序固定，不受 Excel 列順序影響（存檔才不會錯位）
    std=[add(['常駐池'],a,'',ex) for a,ex,lab in allrows if lab=='常駐池']
else:
    std=[add('常駐池',r,'') for r in rows(wb['常駐池'])]
INTRO={
'俞祥璿':'外號「教主」，古典美女，個性單純。四位女主角之一，在劇情中象徵「藝術與靈魂」。聖誕節送給男主的禮物是「禁色」。第二章節中，習海禾開始對她展開攻勢。',
'徐明娟':'外號「阿娟」，同學，四位女主角之一，是個小惡魔般的存在，在劇情中象徵「肉慾與貪歡」。聖誕節正好是男主生日，她送上親手織的圍巾，筆記中也提到了毛毯。',
'黎子瑄':'同學，四位女主角之一，是個小天使，但內心其實最脆弱、最怕傷害別人與被傷害。在劇情中象徵「陪伴與純真」，聖誕節送給男主的禮物是項鍊。',
'汪芯惠':'外號「睿姊」，同學，四位女主角之一，個性冷嬌，在劇情中象徵「純粹的愛戀」。聖誕節送給男主莿桐花的手繩，顏色與約會當天她戴的髮圈一模一樣。',
'葉舒皇':'同學，外號「皇帝」，是劇情主要角色群之一。第二章節的筆記提到，有人在「皇帝」的肉體誘惑下漸漸迷失自我。',
'華城武':'同學，外號「花花」，是劇情主要角色群之一。（詳細設定待補充）',
'習海禾':'同學，與袁楷泰同為劇情中的重要配角。第二章節中，他開始對教主展開攻勢。',
'袁楷泰':'同學，與習海禾同為劇情中的重要配角。（詳細設定待補充）',
'朴始賢':'籃球隊的同學。第二章節中，男主希望能拉他一把、帶給他好的影響，但他反而開始對男主身邊的後宮們展開攻勢。',
'嚴清寬':'怪人同學，劇情主要角色群之一。（詳細設定待補充）',
'王以太':'同學，劇情主要角色群之一。（詳細設定待補充）'}
for c in cards:
    if not c['pool'] and not c['desc'] and c['name'] in INTRO:c['desc']=INTRO[c['name']]   # Excel「簡介」欄優先
    if not c['pool'] and not c['np'] and c['name'] in NEW_NP:c['np']=NEW_NP[c['name']]
ICON={}
for f in sorted(x for x in os.listdir(R+'/屬性圖標') if x.endswith('.png')):
    im=Image.open(R+'/屬性圖標/'+f);im.thumbnail((96,96));cv_=Image.new('RGBA',(96,96),(0,0,0,0));cv_.paste(im,((96-im.width)//2,(96-im.height)//2),im)
    bb=io.BytesIO();cv_.save(bb,'WEBP',quality=82);ICON[f[:-4]]='data:image/webp;base64,'+base64.b64encode(bb.getvalue()).decode()
COVERS={}   # 卡池封面：FGO/卡池封面/卡池名稱.jpg（主頁輪播用；縮到最大 COVERMAX 寬並轉 WebP，檔名＝卡池名稱，日常悠閒＝日常休閑）
COVERMAX=(960,540);COVERQ=82
_cd=os.path.join(R,'卡池封面')
if os.path.isdir(_cd):
    for _f in sorted(os.listdir(_cd)):
        _n,_e=os.path.splitext(_f)
        if _e.lower() not in('.png','.jpg','.jpeg','.webp'):continue
        _im=Image.open(os.path.join(_cd,_f)).convert('RGB');_im.thumbnail(COVERMAX,Image.LANCZOS)
        _b=io.BytesIO();_im.save(_b,'WEBP',quality=COVERQ)
        COVERS[_n.replace('悠閒','休閑')]='data:image/webp;base64,'+base64.b64encode(_b.getvalue()).decode()
pools=[{'name':'常駐池','desc':'常駐角色全員隨機出現。','ids':std,'up':[]}]
_evs=[]
if NEWFMT:
    for a,ex,lab in allrows:
        if lab not in('常駐池','日常休閑','無','新手') and not lab.startswith('[') and lab not in _evs:_evs.append(lab)   # 卡池欄寫「無」＝新手角色（不進任何卡池）
    for sn in _evs:
        ev=[add(folders(sn),a,sn,ex) for a,ex,lab in allrows if lab==sn]
        pools.append({'name':sn,'desc':'限時活動池：常駐池＋活動角色。','ids':std+ev,'up':ev,**({'lock':sn} if sn in('暗無天日','幽冥煞星') else {}),**({'day':DAYS[sn]} if sn in DAYS else {}),**({'dom':DOMS[sn]} if sn in DOMS else {})})
else:
  for sn in [s for s in wb.sheetnames[1:] if s not in('技能表','寶具等級','改動說明','魔王關','魔王關掉落','商店','白方池','速度表','天生技')]:
    ev=[add(sn,r,sn) for r in rows(wb[sn])]
    pools.append({'name':sn,'desc':'限時活動池：常駐池＋活動角色。','ids':std+ev,'up':ev,**({'lock':sn} if sn in('暗無天日','幽冥煞星') else {}),**({'day':DAYS[sn]} if sn in DAYS else {}),**({'dom':DOMS[sn]} if sn in DOMS else {})})
print('missing img',missing);print('封面：',sorted(COVERS),'  缺封面的卡池：',[p['name'] for p in pools if p['name'] not in COVERS]);print(len(std),[(p['name'],len(p['ids']),[cards[i]['name'] for i in p['up']]) for p in pools]);print('cut:',cutlog)
if NEWFMT:
    for a,ex,lab in allrows:   # 新手角色（卡池欄＝「無」）：系統免費發放，不在任何卡池；圖片放在 FGO 資料夾根目錄（例：FGO/羅晟原.jpg）或 FGO/新手/
        if lab in('無','新手'):cards[add(['','新手'],a,'',ex)]['starter']=True
    wv=[add(folders('日常休閑'),a,'日常休閑',ex) for a,ex,lab in allrows if lab=='日常休閑']
    pools.append({'name':'日常休閑','desc':'以白方塊召喚：獲得隨機屬性的素材，並有機會獲得本池四星角色。','ids':wv,'up':[],'white':True})
    for a,ex,lab in allrows:
        if lab.startswith('['):cards[add(folders(lab.strip('[]'),True),a,'魔王關',ex)]['hidden']=True
elif '白方池' in wb.sheetnames:   # 白方塊召喚池：素材＋少量四星角色（抽取邏輯在 tpl.html 的 WHITE 常數）
    wv=[add('白方池',r,'日常休閑') for r in rows(wb['白方池'])]   # 圖片資料夾／工作表仍叫「白方池」，遊戲內顯示名稱為「日常休閑」
    pools.append({'name':'日常休閑','desc':'以白方塊召喚：獲得隨機屬性的素材，並有機會獲得本池四星角色。','ids':wv,'up':[],'white':True})
if '魔王關掉落' in wb.sheetnames:
    for r in rows(wb['魔王關掉落']):
        i_=add('魔王關',r,'魔王關');cards[i_]['hidden']=True
_AFF={}
if '親密度' in wb.sheetnames:
    _ac={}
    for _r in rows(wb['親密度']):
        if _r[0] is None or _r[2] is None or _r[3] is None or not str(_r[2]).strip().isdigit() and not isinstance(_r[2],(int,float)):continue
        a=_ac.setdefault(str(_r[0]).strip(),{'title':str(_r[1] or ''),'lv':{}});a['lv'][int(_r[2])]=int(_r[3])
    for k,a in _ac.items():_AFF[k]={'title':a['title'],'costs':[a['lv'][i] for i in sorted(a['lv'])]}   # 角色以「名稱[卡池]」識別（同名角色在不同卡池是不同的卡）
_LOGIN=None
if '每日登入' in wb.sheetnames:
    _CURK={'魔法石':'stone','鑽石':'diamond','綠方塊':'green','金方塊':'gold','白方塊':'white','榮譽':'honor','皮膚券':'ticket','情書':'letter'}
    _wk,_st={},{}
    for _r in rows(wb['每日登入']):
        _c=str(_r[0] or '').strip()
        if _c=='週間素材' and _r[1] is not None and _r[3]:_wk[int(_r[1])]={'attr':str(_r[3]).strip(),'n':int(_r[4] or 5)}
        elif _c=='連續登入' and _r[1] is not None and _r[3]:
            _k=str(_r[3]).strip()
            if _k in _CURK:_st[int(_r[1])]={'t':'cur','k':_CURK[_k],'n':int(_r[4] or 1)}
            else:print('⚠ 每日登入：看不懂的貨幣名稱',_k)
    if len(_wk)==7 and _st:_LOGIN={'week':[_wk[i] for i in sorted(_wk)],'streak':[_st[i] for i in sorted(_st)]}
    else:print('⚠ 每日登入：週間素材必須有 7 列（週一～週日），連續登入至少 1 列；這次改用內建預設值')
# 角色造型：FGO/角色造型/角色名稱[卡池].jpg|png ；括號內是卡池（常駐池／日常休閑／活動卡池名稱），只有該卡池的同名角色能換造型
SKINLOG=[]
SD=R+'/角色造型'
if os.path.isdir(SD):
    import re
    _sf=[(f,os.path.join(SD,f),0) for f in sorted(os.listdir(SD)) if os.path.isfile(os.path.join(SD,f))]
    for _shop in (SD+'/商城',R+'/商城'):   # 商城：以金方塊購買。放在「角色造型/商城」或直接放在 FGO/商城 都可以
        if os.path.isdir(_shop):_sf+=[(f,os.path.join(_shop,f),1) for f in sorted(os.listdir(_shop)) if os.path.isfile(os.path.join(_shop,f))]
    if os.path.isdir(R+'/親密度'):_sf+=[(f,os.path.join(R,'親密度',f),3) for f in sorted(os.listdir(R+'/親密度')) if os.path.isfile(os.path.join(R,'親密度',f))]   # 親密度特殊卡面：檔名「角色名稱[卡池].png」，滿級自動獲得
    if os.path.isdir(R+'/皮膚券商店'):_sf+=[(f,os.path.join(R,'皮膚券商店',f),2) for f in sorted(os.listdir(R+'/皮膚券商店')) if os.path.isfile(os.path.join(R,'皮膚券商店',f))]   # 皮膚券商店：檔名「角色_卡池_序號.jpeg」（角色可寫名稱或本名），以皮膚券購買
    for f,fp,gold in _sf:
        m=re.match(r'^(.+?)\[(.+?)\](?:_\d+)?\.(png|jpg|jpeg|webp)$',f) if gold in (0,1,3) else re.match(r'^(.+?)_(.+?)_\d+\.(png|jpg|jpeg|webp)$',f)
        if not m: continue
        nm,pl=m.group(1),m.group(2)
        hit=[c for c in cards if (c['name']==nm or c.get('rn')==nm) and (c['pool'] or '常駐池')==pl and not c.get('hidden')]
        if not hit and pl=='魔王關':hit=[c for c in cards if (c['name']==nm or c.get('rn')==nm) and c.get('hidden')]   # 卡池寫「魔王關」＝魔王關掉落的隱藏角色（例：那個女人_魔王關_1.jpg）
        if not hit: SKINLOG.append('找不到對應角色：'+f);continue
        im,_=autocut(Image.open(fp));im=tight(im);im.thumbnail(IMGMAX,Image.LANCZOS);b=io.BytesIO();im.save(b,'WEBP',quality=IMGQ)
        hit[0].setdefault('skins',[]).append(len(ALT));hit[0].setdefault('skinp',[]).append({0:None,1:'gold',2:'ticket',3:'affinity'}[gold]);ALT.append('data:image/webp;base64,'+base64.b64encode(b.getvalue()).decode());SKINLOG.append('造型已綁定：'+f)
print('skins:',SKINLOG)
# ---- 劇情關：Excel「劇情關」工作表定義關卡；FGO/劇情/編號.txt 是劇情腳本（格式見檔案開頭註解）
STORYSTAGES=[{'id':'1-1','name':'放學後的球場','enemy':'失控的排球','attr':'忌妒','n':5,'hp':1500,'atk':120,'stars':1,'desc':'新手教學關：5 隻低血量、低攻擊力的敵人，適合熟悉選牌與戰鬥流程。','file':'1-1.txt','pre':'','cat':'劇情','enemies':[]}]
_EN={}   # 「關卡敵人」工作表：每隻敵人個別設定（編號,順序,名稱,屬性,生命,攻擊,是否BOSS）
if '關卡敵人' in wb.sheetnames:
    for _r in rows(wb['關卡敵人']):
        _EN.setdefault(str(_r[0]).strip(),[]).append((int(_r[1] or 0),{'name':str(_r[2]),'attr':_r[3],'hp':int(_r[4]),'atk':int(_r[5]),'boss':str(_r[6] or '').strip() in('是','Y','y','1','BOSS','boss')}))
def _I(v,d=0):
    try:return int(v)
    except Exception:return d
if '劇情關' in wb.sheetnames:
    STORYSTAGES=[]
    for r in rows(wb['劇情關']):
        if not r[0]:continue
        _sid=str(r[0]).strip();_en=[e for _,e in sorted(_EN.get(_sid,[]),key=lambda x:x[0])]
        STORYSTAGES.append({'id':_sid,'name':r[1],'enemy':r[2] or (_en[0]['name'] if _en else ''),'attr':r[3] or (_en[0]['attr'] if _en else '忌妒'),'n':len(_en) if _en else _I(r[4],1),'hp':_I(r[5],1000),'atk':_I(r[6],100),'stars':_I(r[7],1) or 1,'desc':r[8] or '','file':r[9] or (_sid+'.txt'),'pre':str(r[10]).strip() if len(r)>10 and r[10] else '','cat':str(r[11]).strip() if len(r)>11 and r[11] else '劇情','enemies':_en})
# 刻印關卡（工作表「刻印」）：敵人 1/2/3/6 隻同時在場、掉落不同的刻印；刻印能力欄位由使用者之後設計
SEALS=[]
if '刻印' in wb.sheetnames:
    for _r in rows(wb['刻印']):
        try:_n=int(_r[2])
        except Exception:continue    # 說明列（編號欄空白或數量不是數字）略過
        if _n<1:continue
        _ab=str(_r[11]).strip() if len(_r)>11 and _r[11] else ''
        SEALS.append({'id':str(_r[0]),'name':str(_r[1]),'n':_n,'enemy':str(_r[3] or '守印者'),'attr':str(_r[4] or '傲慢'),'hp':int(float(_r[5] or 10000)),'atk':int(float(_r[6] or 500)),'stars':int(float(_r[7] or 3)),'drop':str(_r[8] or ('刻印'+str(_r[0]))),'rate':float(_r[9] if _r[9] is not None else 1),'desc':str(_r[10] or ''),'ability':'' if _ab.startswith('(待填寫') else _ab})
CFG={'firstStone':3,'stam':{'max':150,'init':150,'sec':60,'coffee':150,'hard':999,'cost':{'mat':[3,5,7],'story':10,'boss':20,'ext':10,'seal':15}}}   # stam＝體力設定（Excel「通用設定」的「體力…」列）
CFG['aff']=_AFF   # 親密度設定（工作表「親密度」）
if '通用設定' in wb.sheetnames:
    for _r in rows(wb['通用設定']):
        if _r[0] and '初次通關' in str(_r[0]) and _r[1] is not None:CFG['firstStone']=int(_r[1])
        elif _r[0] and '自動咖啡' in str(_r[0]) and _r[1] is not None:CFG['autoCoffee']=int(_r[1])
        elif _r[0] and '咖啡持有' in str(_r[0]) and _r[1] is not None:CFG['coffeeHold']=int(_r[1])
        elif _r[0] and '換日時區' in str(_r[0]) and _r[1] is not None:CFG['tz']=int(_r[1])
        elif _r[0] and '體力' in str(_r[0]) and _r[1] is not None:
            _n=str(_r[0]);_v=int(_r[1]);_S=CFG['stam']
            if '消耗' in _n:
                if '素材' in _n:_S['cost']['mat'][0 if '初' in _n else 1 if '中' in _n else 2]=_v
                else:
                    for _k,_w in (('story','劇情'),('boss','魔王'),('ext','外傳'),('seal','刻印')):
                        if _w in _n:_S['cost'][_k]=_v
            elif '儲存' in _n:_S['hard']=_v
            elif '間隔' in _n or '秒' in _n:_S['sec']=_v
            elif '咖啡' in _n:_S['coffee']=_v
            elif '上限' in _n:_S['max']=_S['init']=_v
            elif '初始' in _n:_S['init']=_v
STORIES=[]
for _s in STORYSTAGES:
    _p=os.path.join(R,'劇情',_s['file']);_pages=[];_bg='';_cast=[];_title=_s['name'];_alias={}
    if os.path.exists(_p):
        for _l in open(_p,encoding='utf-8').read().split('\n'):
            _l=_l.strip()
            if not _l or _l.startswith('#'):continue
            _m=re.match(r'^\[場景[:：](.*)\]$',_l)
            if _m:_bg=_m.group(1).strip();continue
            _m=re.match(r'^\[角色[:：](.*)\]$',_l)
            if _m:_cast=[x.strip() for x in _m.group(1).split('|') if x.strip()];continue
            _m=re.match(r'^\[別名[:：](.*)\]$',_l)
            if _m:
                for _a in _m.group(1).split('|'):
                    if '=' in _a:_k,_v=_a.split('=',1);_alias[_k.strip()]=_v.strip()
                continue
            _m=re.match(r'^標題[:：](.*)$',_l)
            if _m:_title=_m.group(1).strip();continue
            _m=re.match(r'^(.{1,12}?)[:：](.*)$',_l)
            if _m:
                _w,_tx=_m.group(1).strip(),_m.group(2).strip()
                _pages.append({'k':'n' if _w=='旁白' else 's','w':_w,'t':_tx,'bg':_bg,'cast':list(_cast)})
    else:print('找不到劇情檔：',_p)
    STORIES.append({'id':_s['id'],'title':_title,'pages':_pages,'alias':_alias})
print('劇情：',[(s['id'],len(s['pages'])) for s in STORIES])
# ---- 帳本設定：遊戲端（DATA.cfg.ledger）與伺服器（server/game-config.json）共用同一份；規則程式碼 server/ledger.js 會內嵌進遊戲 ----
CFG['ledger']={'tz':CFG.get('tz',8),'stam':CFG['stam'],'coffee':SHOP.get('coffee',[]),'coffeeHold':CFG.get('coffeeHold',999),'autoCoffee':CFG.get('autoCoffee',5),'aff':CFG['aff'],**({'login':_LOGIN} if _LOGIN else {})}
_srvdir=os.path.join(BASE,'..','..','server')
_lp=os.path.join(_srvdir,'ledger.js')
if not os.path.isfile(_lp):raise SystemExit('找不到 server/ledger.js（體力／咖啡／親密度規則）；gen.py 必須在完整的專案資料夾（含 server/）裡執行')
_LEDGER=open(_lp,encoding='utf-8').read()
# 禮物箱可派發的項目清單：伺服器用它檢查官方派發的獎勵有沒有打錯字（貨幣／角色「名稱[卡池]」／刻印名稱）
_gift={'cur':['stone','diamond','green','gold','white','honor','ticket','letter'],'chars':sorted({c['name']+'['+(c['pool'] or '常駐池')+']' for c in cards}),'seals':[x['drop'] for x in SEALS]}
open(os.path.join(_srvdir,'game-config.json'),'w',encoding='utf-8').write(json.dumps({**CFG['ledger'],'gift':_gift},ensure_ascii=False,indent=1));print('已輸出 server/game-config.json（伺服器用的帳本設定）')
t=open(os.path.join(BASE,'tpl.html'),encoding='utf-8').read().replace('__IMG__',json.dumps(IMG)).replace('__ALT__',json.dumps(ALT)).replace('__LEDGER__',_LEDGER).replace('__DATA__',json.dumps({'cards':cards,'pools':pools,'skills':SKILLS,'pass':PASS,'icons':ICON,'bosses':BOSSES,'shop':SHOP,'stories':STORIES,'storyStages':STORYSTAGES,'cfg':CFG,'covers':COVERS,'seals':SEALS},ensure_ascii=False))
import hashlib;t=t.replace('__BUILD__',json.dumps(hashlib.sha1(t.encode('utf-8')).hexdigest()[:12]))   # 版本碼：連線配對時兩端必須相同（內容有任何改動就會變）
open(os.path.join(BASE,'..','gacha.html'),'w',encoding='utf-8').write(t);print(len(t)//1024,'KB')   # game/gacha.html：本機試玩用（不進 git）
_srv=os.path.join(BASE,'..','..','server','public')
if os.path.isdir(_srv): open(os.path.join(_srv,'gacha.html'),'w',encoding='utf-8').write(t);print('已同步到 server/public/gacha.html（伺服器提供給玩家的版本，要 commit）')
