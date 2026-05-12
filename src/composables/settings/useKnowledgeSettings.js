import { reactive } from 'vue';
import { cloneKnowledgeEntry, defaultKnowledgeEntries } from '../../constants/room/knowledgeEntries';

const KNOWLEDGE_SETTINGS_KEY = 'roomKnowledgeSettings';

function makeDraft() {
  return { title: '', content: '', tags: '', enabled: true };
}

function fallbackReadJson(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value == null ? fallback : value;
  } catch (_) {
    return fallback;
  }
}

function fallbackWriteJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function useKnowledgeSettings(options = {}) {
  const readJson = options.readJson || fallbackReadJson;
  const writeJson = options.writeJson || fallbackWriteJson;
  const showToast = typeof options.showToast === 'function' ? options.showToast : () => {};

  const knowledge = reactive({
    enabled: true,
    managerOpen: false,
    entries: [],
    editingId: null,
    draft: makeDraft()
  });

  function normalizeEntries(entries) {
    if (!Array.isArray(entries) || !entries.length) return defaultKnowledgeEntries();
    return entries.map(cloneKnowledgeEntry);
  }

  function resetKnowledgeDraft() {
    knowledge.editingId = null;
    knowledge.draft = makeDraft();
  }

  function loadKnowledgeSettings() {
    const saved = readJson(KNOWLEDGE_SETTINGS_KEY, {});
    Object.assign(knowledge, {
      enabled: true,
      managerOpen: false,
      ...saved,
      entries: normalizeEntries(saved.entries),
      editingId: null,
      draft: makeDraft()
    });
  }

  function saveKnowledge(showMessage = true) {
    knowledge.entries = normalizeEntries(knowledge.entries).filter((item) => item.title || item.content);
    writeJson(KNOWLEDGE_SETTINGS_KEY, {
      enabled: Boolean(knowledge.enabled),
      entries: knowledge.entries
    });
    if (showMessage) showToast('角色知识库已保存，回到房间后生效');
  }

  function toggleKnowledgeManager() {
    knowledge.managerOpen = !knowledge.managerOpen;
  }

  function editKnowledgeEntry(item) {
    knowledge.editingId = item.id;
    knowledge.draft = cloneKnowledgeEntry(item);
    knowledge.managerOpen = true;
  }

  function saveKnowledgeEntry() {
    const entry = cloneKnowledgeEntry(knowledge.draft);
    if (!entry.title || !entry.content) {
      showToast('请填写知识条目的标题和内容');
      return;
    }
    const index = knowledge.entries.findIndex((item) => item.id === knowledge.editingId);
    if (index >= 0) knowledge.entries[index] = { ...entry, id: knowledge.editingId };
    else knowledge.entries.unshift(entry);
    resetKnowledgeDraft();
    saveKnowledge(false);
    showToast(index >= 0 ? '知识条目已更新' : '知识条目已添加');
  }

  function deleteKnowledgeEntry(item) {
    if (!confirm(`确定删除知识条目“${item.title}”吗？`)) return;
    knowledge.entries = knowledge.entries.filter((entry) => entry.id !== item.id);
    if (knowledge.editingId === item.id) resetKnowledgeDraft();
    saveKnowledge(false);
    showToast('知识条目已删除');
  }

  function resetKnowledgeDefaults() {
    if (!confirm('确定恢复默认八千代知识库吗？这会覆盖当前知识条目。')) return;
    knowledge.enabled = true;
    knowledge.entries = defaultKnowledgeEntries();
    resetKnowledgeDraft();
    saveKnowledge(false);
    showToast('已恢复默认角色知识库');
  }

  return {
    knowledge,
    loadKnowledgeSettings,
    saveKnowledge,
    toggleKnowledgeManager,
    resetKnowledgeDraft,
    editKnowledgeEntry,
    saveKnowledgeEntry,
    deleteKnowledgeEntry,
    resetKnowledgeDefaults
  };
}
