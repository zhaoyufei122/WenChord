// 无需模型或本机服务的演示，用真实页面和独立样例，不读取或复制学习记录。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { APP_ROOT } from '../runtime/resources.mjs';
import { resumePoints, topicIllustration } from './library.mjs';
import { embed, renderHome, renderMe, renderTopic } from '../ui/pages.mjs';
import { learningLog, LEVELS } from './mastery.mjs';

const examples = [
  {
    slug: 'gradient', title: '梯度下降与学习率', area:'机器学习', age: 6,
    // 演示非内置主题的构图，和模型产出的线条走同一条绘制路径。
    illustration:{lines:[
      ['soft','M36 144 Q107 74 140 111 M214 100 Q272 51 328 112 M86 192 H275 M134 202 H223'],
      ['ink','M47 52 C95 67 105 176 185 176 C247 176 256 120 298 74'],
      ['sky','M48 65 C90 84 101 185 177 185 M219 177 Q248 166 271 125'],
      ['gold',124,104,17],['gold','M116 98 Q120 91 127 94 M86 79 L102 96 M95 66 L105 78'],
      ['ink','M136 55 Q174 80 184 125 M169 115 L184 125 L191 108'],
      ['sky','M186 173 V119 L219 130 L186 141 M252 28 V50 M241 39 H263 M63 117 V131 M56 124 H70'],
      ['gold',274,50,5],['soft',208,65,4],['soft',97,165,3],['sky',299,137,4]
    ]},
    q:'梯度是负的，为什么更新后参数反而变大了？',
    name:'梯度下降', level:2,
    note:'能算出梯度，还想弄清更新方向。', gap:'从 0 出发，把学习率从 0.3 换成 1，走两步后会在哪里？',
    retell:{
      q:'我会这样讲。梯度是负数，减去它就向右走。所以学习率越大，损失就会降得越快。',
      blocks:[
        {t:'text',md:'在这个例子里，**向右走**讲对了。要补的是步子有多大。把学习率从 $0.3$ 提到 $1$，就会一步跨过最低点。'},
        {t:'view',kind:'calc',title:'走得更远，损失降得更多吗？',alt:'同一起点，两种学习率的结果。',
          given:[{sym:'w_0',value:'0',means:'起点'},{sym:"L'(0)",value:'-4',means:'梯度'}],
          lines:[
            {tex:'\\eta=0.3:\\quad w_1=1.2,\\quad L(1.2)=1.64',say:'这一步靠近了最低点，损失比起初的 5 小。'},
            {tex:'\\eta=1:\\quad w_1=4,\\quad L(4)=5',say:'走到了另一侧，离最低点仍有 2 个单位，损失没变。',key:true},
          ]},
        {t:'text',md:'再给刚入门的同学讲一次，你会怎样区分方向和步长？试着用下面这个新例子检验你的解释。'},
        {t:'fold',kind:'quiz',title:'学习率改成 0.75。从 0 出发，跨过最低点后，损失还会下降吗？先猜，再展开核对。',
          md:'**会下降。** 这次 $w_1=0-0.75\\times(-4)=3$，从最低点左边走到了右边。原来离 $2$ 有两格，现在只差一格。所以 $L(3)=(3-2)^2+1=2$，比原来的 $5$ 小。\n\n在这条抛物线上，判断损失是否下降，关键是看走完这一步后离最低点有多远。'},
      ],
    },
    blocks:[
      { t:'text', md:'梯度下降会**减去学习率与梯度的乘积**。在最低点左侧，梯度为负，学习率为正，所以参数向右走。' },
      { t:'view', kind:'calc', title:'用三个数走完一次更新', alt:'从 0 出发，沿负梯度方向前进 1.2。',
        given:[{sym:'w',value:'0',means:'初始参数'},{sym:'\\eta',value:'0.3',means:'学习率'},{sym:'w^*',value:'2',means:'最低点的参数'}],
        lines:[
          {tex:'L(w)=(w-2)^2+1',say:'损失函数在 $w=2$ 时取到最小值 1。'},
          {tex:"L'(0)=2(0-2)=-4",say:'起点的斜率为负，向右移动一点能降低损失。'},
          {tex:'w_{1}=0-0.3\\times(-4)=1.2',say:'这一步往右走了 1.2，损失从 5 降到了 1.64。',key:true},
        ] },
      { t:'view',kind:'plot',title:'换个起点或学习率，下一步会落在哪？',alt:'橙色点表示当前参数，箭头指向更新后的参数。', height:310,
        x:{min:-1,max:5,label:'参数 w'},y:{min:-.5,max:11,label:'损失 L(w)'},
        params:[{name:'w',label:'起点 w',min:-.8,max:4.8,step:.1,value:0},{name:'eta',label:'学习率 η',min:0,max:1,step:.05,value:.3}],
        curves:[{f:'(x-2)^2+1'}],points:[{x:'w'}], tangents:[{at:'w',label:'斜率'}],
        arrows:[{from:['w','(w-2)^2+1'],to:['w-2*eta*(w-2)','((1-2*eta)*(w-2))^2+1']}],
        readouts:[{label:'下一步 w',f:'w-2*eta*(w-2)'},{label:'新损失',f:'((1-2*eta)*(w-2))^2+1'}],note:'橙色点是起点，箭头指向下一步。' },
    ],
  },
  {
    slug:'vectors',title:'向量与几何直觉',area:'线性代数',age:120,
    q:'两个向量的点积为什么能表示它们的方向有多接近？',
    name:'向量点积',level:1,note:'见过点积公式，能做简单代入。',gap:'两个向量互相垂直，点积为什么一定是零？',
    blocks:[
      {t:'text',md:'先把两个向量都缩放到长度 1。这时**点积**就是其中一个向量在另一个方向上的投影长度，投影还带有正负号。'},
      {t:'view',kind:'steps',title:'点积在图上是哪一段？',alt:'两个单位向量从同一点出发，斜向量在水平方向的投影是 0.6。',
        steps:[
          {md:'先画出两个单位向量。绿色箭头 $a$ 指向正右方，橙色箭头 $b$ 斜向上。'},
          {md:'从 $b$ 的箭头向下作垂线。落点在起点右侧，说明投影是正的。'},
          {md:'看下方这段距离。$b$ 沿着 $a$ 的方向走了 $0.6$，所以这两个单位向量的点积是 $0.6$。'},
        ],
        svg:'<svg viewBox="0 0 480 246" xmlns="http://www.w3.org/2000/svg">' +
          '<path d="M50 178H435 M109 200V17" fill="none" stroke="currentColor" opacity=".18"/>' +
          '<path d="M109 178L299 178M109 178L223 26" fill="none" stroke="currentColor" opacity=".16" stroke-width="13" stroke-linecap="round"/>' +
          '<path d="M109 178H299l-12-7m12 7-12 7" stroke="var(--accent)" stroke-width="4" stroke-linejoin="round" fill="none"/>' +
          '<path d="M109 178L223 26l-13 5m13-5-1 14" stroke="#ef8048" stroke-width="4" stroke-linejoin="round" fill="none"/>' +
          '<g font-size="17"><text x="315" y="183">a</text><text x="236" y="30">b</text><text x="90" y="195">0</text><text x="294" y="208">1</text></g>' +
          '<g data-step="2"><path d="M223 37V178" stroke="currentColor" stroke-dasharray="5 4" fill="none"/><path d="M210 178v-13h13" stroke="currentColor" stroke-width="1.5" fill="none"/><circle cx="223" cy="178" r="5" fill="#ef8048"/></g>' +
          '<g data-step="3"><path d="M109 202v10H223v-10" fill="none" stroke="var(--accent)" stroke-width="2.5"/><text x="166" y="234" text-anchor="middle" font-size="18" fill="var(--accent)">0.6</text></g></svg>'},
      {t:'view',kind:'formula',title:'夹角决定了投影',tex:'\\mathbf a\\cdot\\mathbf b = \\lVert\\mathbf a\\rVert\\,\\lVert\\mathbf b\\rVert\\cos\\theta',parts:[{sym:'\\theta',means:'两个向量之间的夹角。'},{sym:'\\cos\\theta',means:'单位向量的有向投影。'}]},
      {t:'view',kind:'plot',title:'夹角从 0° 转到 180°',alt:'两个单位向量的点积随夹角变化。',x:{min:0,max:180,label:'夹角（度）'},y:{min:-1.25,max:1.25,label:'点积'},curves:[{f:'cos(x*pi/180)'}],params:[{name:'angle',min:0,max:180,value:60,step:5,label:'夹角'}],points:[{x:'angle'}],readouts:[{label:'点积',f:'cos(angle*pi/180)'}]},
    ],
  },
  {
    slug:'attention',title:'读懂自注意力机制',area:'深度学习',age:1440,
    q:'注意力权重是怎么从两个分数算出来的？',
    name:'Softmax',level:2,note:'知道权重加起来等于 1。',gap:'两个分数都加上 10，算出的权重会变化吗？',
    follow:{
      q:'所以只要第二个分数是第一个的两倍，分到的权重也会翻倍，对吗？',
      blocks:[
        {t:'text',md:'你抓住了**按比例分配**这一步。偏差出在取比例时用的数。Softmax 先取指数，再按指数值分配权重。'},
        {t:'view',kind:'calc',title:'把原始分数换成 1 和 2',alt:'分数翻倍时，权重的比值为 e。',
          given:[{sym:'s_1',value:'1',means:'第一个分数'},{sym:'s_2',value:'2',means:'第二个分数'}],
          lines:[
            {tex:'e^1\\approx 2.72,\\qquad e^2\\approx 7.39',say:'先取指数，这两个数的比例变了。'},
            {tex:'\\frac{p_2}{p_1}=\\frac{e^2}{e^1}=e\\approx 2.72',say:'两个权重有相同的分母，求比值时它们抵消了。'},
            {tex:'\\frac{p_2}{p_1}=e^{s_2-s_1}',say:'决定比例的是分数差。两者相差 $\\ln 2$ 时，第二个权重刚好是第一个的两倍。',key:true},
          ]},
      ],
    },
    blocks:[
      {t:'text',md:'**Softmax** 先把分数变成正数，再按它们各自占总和的比例分配权重。'},
      {t:'view',kind:'calc',title:'只有两个候选时',alt:'0 和 ln 2 对应三分之一和三分之二。',given:[{sym:'s_1',value:'0',means:'第一个分数'},{sym:'s_2',value:'\\ln 2',means:'第二个分数'}],lines:[
        {tex:'e^0=1,\\quad e^{\\ln 2}=2',say:'指数函数把两个分数转为 1 和 2。'},
        {tex:'Z=1+2=3',say:'一共分成三份。'},
        {tex:'p_1=\\frac{1}{3},\\qquad p_2=\\frac{2}{3}',say:'第二个候选分到第一个的两倍。',key:true},
      ]},
    ],
  },
  {
    slug:'sound', title:'从波形看声音',area:'物理',age:2880,
    q:'音量变大和音调变高，波形有什么区别？',
    name:'频率与振幅',level:3,note:'可以解释纯音波形的高低和疏密。',gap:'',
    blocks:[
      {t:'text',md:'对于同一段纯音，**振幅**增大时波峰更高，**频率**增大时同样长的时间里波峰更密。'},
      {t:'view',kind:'plot',title:'同样的一秒里，波峰有多高、多密？',alt:'慢放的波形示意。',x:{min:0,max:1,label:'时间（秒）'},y:{min:-2.5,max:2.5,label:'位移'},curves:[{f:'A*sin(2*pi*f*x)'}],params:[{name:'A',min:0,max:2,step:.1,value:1,label:'振幅'},{name:'f',min:1,max:8,step:1,value:3,label:'频率'}],note:'这里用慢速振动示意声波。'},
    ],
  },
];

// 独立编写的离线课。主线、两层追问、复述和标记使用正式记录格式。
function gradientPractice(root) {
  const added=[];
  const add=(id,q,md,fig,extra={})=>{
    const item={id,q,at:new Date(Date.parse(root.at)+(added.length+1)*13000).toISOString(),
      blocks:[{t:'text',md},fig],...extra};
    added.push(item);
    return item;
  };
  function range(s,text) {
    const start=s.indexOf(text);
    if(start<0) throw new Error('示例引用未匹配');
    return {start,end:start+text.length,text};
  }
  const anchor=(item,words)=>({qa:item.id,...range(item.blocks[0].md.replaceAll('**',''),words)});
  const formula=(title,tex,read)=>({t:'view',kind:'formula',title,tex,read,alt:read});
  const slope=add('slope','可以把负梯度想象成下山的方向吗？',
    '想象你站在山坡上，向右走一点，高度会下降。这个位置的斜率是负的，沿负梯度走就是向右。',
    formula('斜率和行走方向',"L'(w)<0 \\quad\\Rightarrow\\quad -L'(w)>0",'约定向右是正方向。'),
    {thread:'hill',anchor:anchor(root,'梯度为负'),color:'sky'});
  add('bottom','站在谷底，还会继续走吗？',
    '在这条抛物线的最低点，切线水平，梯度就是零。沿用这次的更新公式，参数会原地不动。',
    formula('从最低点更新',"w_1=2-0.3\\times 0=2",'只讨论普通梯度下降。'),
    {thread:'floor',anchor:anchor(slope,'站在山坡上')});
  add('height','那梯度是我离谷底的距离吗？',
    '梯度描述当前位置的坡度。即使离谷底一样远，在更陡的山上，梯度的绝对值也会更大。',
    formula('同样的距离，不同的坡度',"L(w)=a(w-2)^2,\\quad L'(w)=2a(w-2)",'固定起点，增大正数 a，坡度会变大。'),{thread:'hill'});
  add('right','如果从最低点右边出发，更新方向会反过来吗？',
    '会。从 3 出发，梯度变成正数。更新时减去一个正数，参数就往左走了。',
    {t:'view',kind:'calc',title:'从右侧出发',alt:'从 3 走到 2.4。',lines:[
      {tex:"L'(3)=2(3-2)=2",say:'此时斜率为正。'},
      {tex:'w_1=3-0.3\\times 2=2.4',say:'从右边靠近最低点。',key:true}]});
  const once=add('once','学习率选多少，可以一次就走到最低点？',
    '在这条抛物线上，学习率取 0.5 时，走的距离正好等于离最低点的距离。',
    formula('恰好走到最低点','w_1=w_0-0.5\\times 2(w_0-2)=2','初始值换成 3 也成立。'),{got:'half'});
  once.qmarks=[range(once.q,'一次就走到最低点')];
  add('why','换一条更陡的曲线，0.5 还合适吗？',
    '把原来的平方项乘以 2，同一位置的梯度就会加倍。要恰好走到最低点，学习率也得减半。',
    formula('坡度加倍，步长系数减半','w_1=w_0-0.25\\times 4(w_0-2)=2','先确定损失函数，再选学习率。'),
    {thread:'steeper',anchor:anchor(once,'学习率取 0.5')});
  add('swing','为什么参数会在最低点两侧来回跳？',
    '学习率取 1 时，从 0 出发会到 4。再走一次，梯度反向，参数又回到了 0。',
    {t:'view',kind:'calc',title:'连续走两次',alt:'在 0 和 4 之间来回跳。',lines:[
      {tex:'w_1=0-1\\times(-4)=4',say:'跨过最低点。'},
      {tex:'w_2=4-1\\times 4=0',say:'离最低点的距离一直是 2。',key:true}]});
  add('curvature','只知道斜率，还能挑出一步走到谷底的学习率吗？',
    '只看当前斜率不够。两条曲线在这一点可以有一样的坡度，却在不同的位置触底。对于二次函数，还需要知道曲线有多弯。',
    formula('二次函数的步长','L(w)=a(w-b)^2, \\quad \\eta=1/(2a)','当 a 大于零，沿负梯度更新一次恰好到 b。'),
    {thread:'steeper'});
  return added;
}

export function demoPage() {
  const {slug,title,q,blocks}=examples[0];
  const root={id:'q0',q,blocks,at:new Date().toISOString()};
  const data={qa:[root,...gradientPractice(root)]};
  return renderTopic('',{title,slug,sources:[]},{preview:true,label:'示例课',files:false})
    .replace('<div class="app"',()=>'<script>window.__VL_DATA='+embed(data)+'</script><div class="app"')
    .replace('</style>','.cdel{display:none!important}</style>');
}

export function buildPreview(dir = path.join(APP_ROOT, 'local', 'preview')) {
  fs.mkdirSync(dir, {recursive:true});
  const ui = { preview:true, label:'离线示例', files:false };
  function write(name, html) {
    const output = html.replaceAll('"/_vendor/', '"vendor/')
      .replaceAll('href="/"', 'href="index.html"')
      .replaceAll('href="/_me/', 'href="me.html')
      .replace('</style>', '.pdel, .cdel { display:none!important; }</style>');
    fs.writeFileSync(path.join(dir, name + '.html'), output);
  }
  const topics = [], concepts = [], list = [];
  for (const [i,x] of examples.entries()) {
    const {slug,title,area,q,name,note,gap,level,blocks}=x;
    const at = new Date(Date.now() - x.age*60000).toISOString();
    const qa = { id:'q'+i, q, at, blocks };
    const topic = { slug,title,createdAt:at,learner:'',sources:[],illustration:x.illustration };
    const qas=[qa];
    if(slug==='gradient') qas.push(...gradientPractice(qa));
    if(x.follow) qas.push({...x.follow,id:qa.id+'b',at:new Date(Date.parse(at)+60000).toISOString(),replyTo:{qa:qa.id,text:q}});
    const last=qas.filter(e=>!e.thread).at(-1);
    if(x.retell) qas.push({...x.retell,id:qa.id+'r',thread:'teach',retell:{qa:qa.id},at:new Date(Date.parse(at)+120000).toISOString()});
    topics.push({...topic,illustration:topicIllustration(topic,qas),icon:[0,1,3,4][i],...resumePoints(qas),at:qas.at(-1).at});
    list.push(...qas.map(qa=>({title,slug,qa,retell:!!qa.retell})));
    const evidence=qas.map(e=>({slug,qa:e.id,thread:e.thread,at:e.at,what:e.q})).reverse();
    const pathParts=slug==='gradient'?['机器学习','优化方法']:slug==='attention'?['机器学习','神经网络']:[area];
    concepts.push({ id:slug,name,note,area,path:pathParts,level,gaps:gap?[gap]:[],due:!!gap,review:gap?'2000-01-01':'',last:last.at,topics:[{slug,title}],evidence });
    const html = renderTopic('', topic, ui).replace('<div class="app"', () => '<script>window.__VL_DATA=' + embed({qa:qas}) + '</script>\n<div class="app"');
    write(slug,html);
  }
  const reviews = concepts.filter(c=>c.due).map(c=>({ id:c.id, name:c.name, gap:c.gaps[0], level:LEVELS[c.level] }));
  write('index',renderHome({topics,models:[],me:{concepts:concepts.length,due:reviews.length,reviews}}, ui));
  const demoMoves=concepts.filter(c=>['attention','vectors'].includes(c.id)).map(c=>({
    id:c.id,from:c.path,to:['机器学习','注意力机制',c.id==='vectors'?'相似度':'权重归一化'],
  }));
  write('me',renderMe({concepts,demoMoves,log:learningLog('',list),digest:{},levels:LEVELS,learner:'',summary:'你能用曲线解释变化，也在练习把公式里的每一个量换成具体的数。下一次可以试试，改变一个条件后，先预测结果再计算。',style:'先看小例子和直观图，再动手推导。'}, ui));
  fs.cpSync(path.join(APP_ROOT,'vendor'), path.join(dir,'vendor'),{recursive:true});
  fs.copyFileSync(path.join(APP_ROOT,'LICENSE'),path.join(dir,'LICENSE'));
  return path.join(dir,'index.html');
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(pathToFileURL(buildPreview()).href);
}
