export const parseModes = [
  {
    mode: 'pipeline',
    label: 'Pipeline',
    backend: 'pipeline',
    description: '版面检测、OCR、表格与公式识别，可使用 CPU。',
  },
  {
    mode: 'local',
    label: '本地推理',
    backend: 'hybrid-engine',
    description: '在本机运行混合模型，需要 GPU 和已下载的模型。',
  },
  {
    mode: 'remote',
    label: '远程推理',
    backend: 'hybrid-http-client',
    description: '将模型推理交给远程服务器，适合本机算力有限时。',
  },
] as const

export type ParseMode = (typeof parseModes)[number]['mode']

export function modeToBackend(mode: ParseMode): string {
  return parseModes.find((option) => option.mode === mode)?.backend ?? 'hybrid-engine'
}
