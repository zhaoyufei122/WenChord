(function () {
  const {
    el,
    button
  } = WenReader;
  const nameOf = f => f.webkitRelativePath || f.name;
  const readable = f => f.size <= 1048576 && /\.(md|txt|rst|tex|py|m|ipynb|ts|js|cpp|c|h|rs|csv|go|java)$/i.test(f.name) && !/(^|\/)(\.|node_modules\/|venv\/|dist\/|build\/)|(^|[\/._-])(password|secret|credential|token|api[-_]?key)s?\b/i.test(nameOf(f));
  function materials(state, invalidate, open, tell) {
    function remove(i) {
      state.files.splice(i, 1);
      invalidate();
    }
    function overview() {
      const strip = el('div', 'file-strip');
      for (const [i, item] of state.files.entries()) {
        const chip = el('div', 'chip');
        if (item.url) {
          const photo = el('img');
          photo.src = item.url;
          photo.alt = item.name;
          chip.append(photo);
        }
        const name = el('span', '', item.name);
        name.title = item.name;
        const close = button('×', () => remove(i), 'clear');
        close.setAttribute('aria-label', '移除 ' + item.name);
        chip.append(name, close);
        strip.append(chip);
      }
      return strip;
    }
    async function addImages(files) {
      for (const file of files) {
        if (state.files.filter(f => f.url).length >= 4) {
          tell('最多选择四张图片');
          break;
        }
        if (!['image/jpeg', 'image/webp', 'image/png'].includes(file.type) || file.size > 3000000) {
          tell('请选择小于 3 MB 的 PNG、JPEG 或 WebP');
          continue;
        }
        const url = await new Promise(resolve => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(file);
        });
        if (url) state.files.push({
          name: file.name || '截图',
          url
        });
      }
      invalidate();
    }
    function collect(files) {
      const available = files.filter(readable).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
      if (!available.length) {
        tell('未找到 1 MB 以内的文本、Markdown 或源代码文件');
        return;
      }
      const panel = open('选择资料');
      const list = el('div', 'file-grid');
      const filter = el('input', 'search');
      filter.placeholder = '按文件名筛选';
      const chosen = new Set();
      const save = button('添加', async () => {
        save.disabled = true;
        try {
          const items = await Promise.all([...chosen].map(async f => ({
            name: nameOf(f),
            text: (await f.text()).slice(0, 12000)
          })));
          state.files.push(...items);
          invalidate();
          panel.closest('dialog').close();
        } catch {
          tell('请重新选择文件');
          save.disabled = false;
        }
      }, 'primary');
      const count = () => {
        save.disabled = !chosen.size;
        save.textContent = '添加所选 · ' + chosen.size;
      };
      const draw = () => {
        const term = filter.value.trim().toLowerCase();
        list.replaceChildren();
        for (const f of available.filter(x => nameOf(x).toLowerCase().includes(term)).slice(0, 250)) {
          const label = el('label', 'file-line');
          label.title = nameOf(f);
          const check = el('input');
          check.type = 'checkbox';
          check.checked = chosen.has(f);
          check.onchange = () => {
            if (check.checked && chosen.size + state.files.filter(f => !f.url).length >= 12) {
              check.checked = false;
              tell('一次最多选 12 份资料');
              return;
            }
            check.checked ? chosen.add(f) : chosen.delete(f);
            count();
          };
          label.append(check, el('span', '', nameOf(f)));
          list.append(label);
        }
      };
      filter.oninput = draw;
      count();
      draw();
      panel.append(filter, el('p', 'muted', '只保存勾选文件的前 12,000 个字符。提交前请排除密钥和私人资料。'), list, save);
    }
    function choose(type) {
      const input = el('input');
      input.type = 'file';
      input.multiple = true;
      if (type === 'directory') input.webkitdirectory = true;
      if (type === 'image') input.accept = 'image/png,image/jpeg,image/webp';
      input.onchange = () => type === 'image' ? addImages([...input.files]) : collect([...input.files]);
      input.click();
    }
    function picker(kind) {
      const labels = {
        image: '图片',
        file: '资料',
        directory: '文件夹'
      };
      return button(labels[kind], () => choose(kind), 'minor');
    }
    return {
      overview,
      addImages,
      choose,
      picker
    };
  }
  globalThis.WenMaterials = materials;
})();
