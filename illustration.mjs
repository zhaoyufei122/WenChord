// 只给模型坐标和几种笔触。这个纯函数也嵌入离线学习页，保存问答前和读取时使用同一份规则。
export function normalizeSketch(value) {
  const rows=value?.lines;
  if (!Array.isArray(rows) || rows.length<2 || rows.length>24) return null;
  const lines=[];
  let size=0;
  for (const row of rows) {
    if (!Array.isArray(row) || !['ink','sky','gold','soft'].includes(row[0])) return null;
    const [pen,d]=row;
    if (row.length===4 || row.length===5) {
      const [,x,y,rx,ry=rx]=row;
      if (![x,y,rx,ry].every(Number.isFinite) || rx<1 || ry<1 ||
          x-rx<0 || x+rx>360 || y-ry<0 || y+ry>220) return null;
      lines.push(row.slice());
      continue;
    }
    if (row.length!==2 || typeof d!=='string' || d.length>512 ||
        !/^\s*M[MLHVQCZ0-9,.\s]+$/.test(d)) return null;
    // 只接受绝对坐标。允许 SVG 的连续坐标对，重新拼成路径后才交给绘图器。
    const tokens=d.replace(/([MLHVQCZ])/g,' $1 ').trim().split(/[\s,]+/);
    const arity={M:2,L:2,H:1,V:1,Q:4,C:6,Z:0};
    let drawn=false;
    for (let i=0;i<tokens.length;) {
      const op=tokens[i++], n=arity[op];
      if (n===undefined) return null;
      if (op==='Z') {
        if (!drawn) return null;
        continue;
      }
      let groups=0;
      do {
        for (let j=0;j<n;j++) {
          const s=tokens[i++];
          if (!s || !/^\d{1,3}(?:\.\d{1,2})?$/.test(s) ||
              Number(s) > (op==='V' || j%2 ? 220 : 360)) return null;
        }
        groups++;
      } while (i<tokens.length && arity[tokens[i]]===undefined);
      if (op!=='M' || groups>1) drawn=true;
    }
    const path=tokens.join(' ');
    if (!drawn || path.length>512 || (size+=path.length)>3400) return null;
    lines.push([pen,path]);
  }
  return {lines};
}

// 由本机指定画布、线宽、配色和深色主题。只使用校验后的几何数值，拒绝外来 SVG 或图像地址。
export function sketchSvg(value) {
  const sketch=normalizeSketch(value);
  if (!sketch) return '';
  const strokes=sketch.lines.map(row=>{
    const [pen,x,y,rx,ry=rx]=row;
    const shape=row.length===2 ? '<path d="'+x+'"' :
      '<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'"'+(rx<=3 && ry<=3?' fill="currentColor"':'');
    return shape+' class="'+pen+'"/>';
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="220" viewBox="0 0 360 220" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">'+
    '<style>path,ellipse{stroke:currentColor}.ink{color:#2357b0;stroke-width:3.1}.sky{color:#5994e2;stroke-width:2.3}.soft{color:#97beed;stroke-width:1.8}.gold{color:#e78b2e;stroke-width:3}'+
    '@media(prefers-color-scheme:dark){.ink{color:#b7d9ff}.sky{color:#7eb5ff}.soft{color:#597fae}.gold{color:#ffbc70}}</style>'+
    strokes.join('')+'</svg>';
}

// 没有模型、尚未开题或旧项目时立即显示。新图由模型自由构图，不要求选择这里的题材。
export const sketches={
  reward:{lines:[
    ['soft','M78 187 C20 178 44 119 106 93 M238 151 Q298 118 303 81 M58 103 H85 M71 92 H98 M82 81 H94 M233 190 H256 M149 202 H215'],
    ['sky','M60 139 H87 M41 149 H75 M76 129 H93 M222 179 H237 M261 124 L270 115 M279 119 L283 113'],
    ['gold','M271 24 L279 43 L300 46 L284 60 L287 81 L269 70 L250 79 L254 58 L240 43 L261 42 Z M270 39 L273 49 L283 51'],
    ['gold','M305 27 L314 18 M313 45 L326 42 M298 13 L299 8 M211 39 L219 32 M222 51 L229 50'],
    ['sky','M149 46 L142 30 M179 95 L181 102 L155 107 L153 100'],
    ['gold',140,25,5],
    ['ink','M122 68 Q119 53 136 49 L178 41 Q195 38 198 55 L201 71 Q204 87 187 91 L143 100 Q127 102 125 85 Z'],
    ['sky','M139 74 Q137 63 148 60 L183 53 Q193 52 194 63 L195 69 Q196 78 186 80 L152 87 Q142 89 140 80 Z M131 60 L140 58'],
    ['ink','M156 70 L157 76 M180 65 L181 71 M165 76 Q170 79 173 74 M124 72 Q109 70 114 84 Q116 92 126 87'],
    ['ink','M145 110 Q171 100 188 102 Q197 102 198 115 L189 141 Q188 149 177 151 L155 153 Q144 154 142 142 L138 124 Q136 114 145 110 Z'],
    ['gold','M161 118 L170 125 L181 113 M162 132 L170 137 L181 127'],
    ['ink','M199 111 L214 103 L226 86 M196 126 L222 115 L236 94 M225 86 Q226 76 235 75 Q241 74 241 80 L236 84 Q244 83 244 88 Q243 95 236 94'],
    ['sky','M212 105 L221 114 M222 93 L230 100 M104 128 L110 138 M119 116 L125 127'],
    ['ink','M139 112 L117 114 L98 127 M139 126 L124 128 L106 139 M98 127 Q87 128 87 138 Q89 145 96 140 Q101 146 106 139'],
    ['ink','M148 152 L132 173 L107 159 M164 153 L142 184 Q135 193 124 187 L98 173 M107 159 L97 151 Q90 146 86 154 L79 172 Q77 181 88 180 L98 173 Z'],
    ['ink','M181 151 L203 154 Q213 154 214 165 L212 186 M161 158 L171 168 L198 169 L197 186 M195 186 L214 186 Q231 186 229 196 H198 Q193 196 195 186 Z'],
    ['sky','M87 165 L99 170 M200 176 L211 176 M146 164 L156 169 M179 158 L193 159'],
    ['gold',65,69,4],['sky','M301 146 V164 M292 155 H310 M87 45 V57 M81 51 H93'],
    ['soft',264,177,3],['soft',44,122,2]
  ]},
  robotics:{lines:[
    ['soft','M41 190 H191 M208 190 H310 M73 201 H142 M229 202 H275 M59 132 C25 51 133 11 202 27 M278 53 Q306 64 309 100'],
    ['sky','M44 85 L45 75 M54 59 L59 52 M298 128 V141 M291 135 H305 M88 30 V44 M81 37 H95'],
    ['ink','M70 187 L77 171 Q79 166 87 166 H148 Q156 166 159 172 L166 187 Z M86 165 V154 Q86 148 92 148 H144 Q150 148 150 154 V165'],
    ['sky','M91 177 H102 M110 177 H113 M122 177 H125 M128 154 H142'],
    ['ink','M98 147 V135 Q98 119 115 117 Q134 116 137 135 V147 M104 120 L132 73 M136 127 L162 84'],
    ['ink',117,134,7],['sky','M114 114 L132 84 M141 96 L133 111 M147 104 L153 92'],
    ['ink',151,62,22],['sky',151,62,12],['gold',151,62,4],
    ['ink','M171 52 L222 74 M166 78 L211 97 M209 91 L214 76 Q217 69 224 71 L239 77 Q245 80 242 87 L237 98 Q235 104 228 101 L214 97 Q208 95 209 91 Z'],
    ['sky','M181 65 L204 75 M175 70 L200 80 M224 79 L220 91 M232 82 L228 94'],
    ['ink','M237 97 L250 102 L255 91 L243 85 M250 102 L225 112 L223 130 L230 134 M255 91 L281 117 L274 135 L267 137'],
    ['gold','M249 126 L270 137 L249 149 L228 137 Z M228 137 V162 L249 175 L270 162 V137 M249 149 V175'],
    ['gold','M260 53 V69 M252 61 H268 M188 131 L199 142 M182 151 L196 154 M206 121 L210 134'],
    ['sky',73,116,6],['soft',297,171,4],['sky',211,40,3],['soft',59,164,2]
  ]},
  doa:{lines:[
    ['soft','M54 161 L264 196 M54 171 L264 206 M93 103 L150 46 M163 114 L225 52 M231 128 L287 72'],
    ['sky','M93 95 V103 H101 M163 106 V114 H171 M231 120 V128 H239'],
    ['ink','M70 118 Q70 104 82 106 Q94 108 94 122 V143 Q94 155 82 153 Q70 151 70 139 Z M140 130 Q140 116 152 118 Q164 120 164 134 V155 Q164 167 152 165 Q140 163 140 151 Z M210 142 Q210 128 222 130 Q234 132 234 146 V167 Q234 179 222 177 Q210 175 210 163 Z'],
    ['sky','M62 132 V140 Q62 158 82 161 Q102 164 102 144 V138 M132 144 V152 Q132 170 152 173 Q172 176 172 156 V150 M202 156 V164 Q202 182 222 185 Q242 188 242 168 V162'],
    ['ink','M82 162 V175 M71 173 L93 177 M152 174 V187 M141 185 L163 189 M222 186 V199 M211 197 L233 201'],
    ['sky','M71 120 L80 122 M71 127 L79 128 M71 134 L80 136 M141 132 L150 134 M141 139 L149 140 M141 146 L150 148 M211 144 L220 146 M211 151 L219 152 M211 158 L220 160'],
    ['gold',261,40,11],['gold','M261 13 V20 M284 19 L278 24 M288 44 L281 43 M240 20 L246 26'],
    ['ink','M258 68 Q235 65 232 42 M256 85 Q219 82 215 44 M252 102 Q202 97 198 48'],
    ['sky','M167 49 Q171 84 200 103 M187 116 Q150 95 149 61'],
    ['soft','M42 90 H52 L57 81 L64 97 L72 66 L81 94 L87 82 L91 90 H103 M262 161 H272 L276 151 L282 167 L289 136 L297 165 L303 149 L308 161 H324'],
    ['sky',113,45,4],['soft',304,106,3],['gold','M123 81 V93 M117 87 H129']
  ]},
  study:{lines:[
    ['soft','M62 151 C14 137 41 94 103 89 M242 118 C303 109 328 126 298 146 M105 190 H148 M205 190 H245 M126 202 H223'],
    ['ink','M172 136 Q145 109 85 111 L68 160 Q130 157 172 184 Q213 157 276 160 L258 111 Q201 109 172 136 Z M172 136 V184'],
    ['sky','M80 124 L69 125 L54 172 Q112 168 166 186 M263 124 L274 125 L289 172 Q233 168 178 186 M99 124 Q132 124 156 139 M95 136 Q119 135 139 143 M245 124 Q211 125 189 139 M249 136 Q226 135 207 144'],
    ['gold','M134 101 C73 83 133 45 140 75 C146 102 80 74 115 46 M148 103 Q167 105 185 82'],
    ['ink','M167 54 L267 19 L232 95 L209 73 L195 87 L194 65 Z M194 65 L267 19 L209 73 M195 87 L204 70'],
    ['sky','M215 64 L246 39 M219 103 L227 100 M268 56 L279 31'],
    ['gold','M68 48 Q68 61 54 62 Q68 62 68 76 Q69 62 82 62 Q69 61 68 48 Z M291 69 V85 M283 77 H299'],
    ['soft',153,28,5],['sky',313,111,3],['sky',53,114,3],['gold',297,182,3]
  ]}
};

export const sketchPrompt = '给整个项目画一幅独有的无字装饰线稿。选与主题最贴切的具体物体和动作，自由构图，主体居中，占画幅约三分之二，留白。比如园艺可以画抽新芽的花盆，天文学可以画带光环的行星。不要写概念、字母、标题、外链或 SVG 标签。' +
  '用 lines 数组给出 5 到 12 笔。画布 360×220，左上角为原点，坐标取画布内的整数。每笔可用 ["ink","M 60 90 Q 180 200 300 90"] 这样的绝对路径（仅 M 移动、L 直线、Q 二次曲线、C 三次曲线、Z 闭合），也可用 ["gold",180,76,14] 画圆或 ["sky",180,110,80,26] 画椭圆（中心 x、y、半径或两个半径）。ink 蓝色画主体，sky 浅蓝画细节，gold 暖黄点缀，soft 淡蓝画远景。';
