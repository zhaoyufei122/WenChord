import { Notice, short } from '../core/notebooks.mjs';
export async function suggestPaths(books, connection, launch) {
  const topics = books.filter(book => !book.archived).slice(0, 80);
  if (!topics.length) throw new Notice('还没有可整理的项目');
  const task = launch(connection, {
    system: '你是课程编辑。只整理分类，不回答标题里的问题。将每个项目归到 1 至 3 层短分类，例如 机器人 / VLA / 结构。返回 JSON 字符串数组，依照输入顺序，每个标题对应一个分类。',
    prompt: JSON.stringify(topics.map(({
      title,
      area
    }) => ({
      title,
      area
    }))),
    images: []
  });
  const result = await task.done;
  if (result.error) throw new Notice('整理失败，请检查模型连接');
  let paths;
  try {
    paths = JSON.parse(result.text.trim().replace(/^\x60{3}(json)?\s*|\s*\x60{3}$/gi, ''));
  } catch {}
  if (!Array.isArray(paths) || paths.length !== topics.length) throw new Notice('模型返回的分类数量不匹配，保留了已有分类');
  const choices = [];
  for (const [index, book] of topics.entries()) {
    const path = short(paths[index], 60).split(/[\/>›]/).map(part => part.trim()).filter(Boolean);
    if (!path.length || path.length > 3 || path.some(x => x.length > 20 || /[\r\n<>]/.test(x))) continue;
    const area = path.join(' / ');
    if (area !== book.area) choices.push({
      id: book.id,
      revision: book.revision,
      area,
      title: book.title,
      previous: book.area
    });
  }
  return choices;
}
