import { useEffect, useMemo, useState } from "react"
import { useToast } from "../../contexts/toast"
import { Button } from "../ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "../ui/dialog"
import { Input } from "../ui/input"

type Config = {
  extractionModel?: string
  solutionModel?: string
  debuggingModel?: string
  ollamaHost?: string
}

type MemoryState = {
  longTermSummary: string
  preferences: {
    preferredLanguage: string | null
    explanationStyle: "concise" | "balanced" | "detailed"
    inputStyle: "text-heavy" | "screenshot-heavy" | "mixed"
    responseTraits: string[]
    commonTopics: string[]
    debuggingFrequency: "low" | "medium" | "high"
  }
  history: Array<{ id: string }>
}

type OllamaModel = {
  name: string
  size?: number
  modifiedAt?: string
}

interface SettingsDialogProps {
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

const MODEL_FIELDS = [
  {
    key: "extractionModel" as const,
    title: "Problem Extraction",
    description: "Model vision/text yang dipakai untuk membaca screenshot soal."
  },
  {
    key: "solutionModel" as const,
    title: "Solution Generation",
    description: "Model utama untuk menyusun solusi dan penjelasan."
  },
  {
    key: "debuggingModel" as const,
    title: "Debugging",
    description: "Model yang dipakai saat menganalisis kode dan perbaikan."
  }
]

const formatModelMeta = (model: OllamaModel) => {
  const meta: string[] = []

  if (typeof model.size === "number" && Number.isFinite(model.size)) {
    const sizeGb = model.size / 1024 / 1024 / 1024
    meta.push(`${sizeGb.toFixed(sizeGb >= 10 ? 0 : 1)} GB`)
  }

  if (model.modifiedAt) {
    const date = new Date(model.modifiedAt)
    if (!Number.isNaN(date.getTime())) {
      meta.push(`updated ${date.toLocaleDateString()}`)
    }
  }

  return meta.join(" | ")
}

export function SettingsDialog({
  open: externalOpen,
  onOpenChange
}: SettingsDialogProps) {
  const [open, setOpen] = useState(externalOpen || false)
  const [ollamaHost, setOllamaHost] = useState("http://localhost:11434")
  const [extractionModel, setExtractionModel] = useState("")
  const [solutionModel, setSolutionModel] = useState("")
  const [debuggingModel, setDebuggingModel] = useState("")
  const [models, setModels] = useState<OllamaModel[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isRefreshingModels, setIsRefreshingModels] = useState(false)
  const [connectionMessage, setConnectionMessage] = useState<string>("")
  const [memoryState, setMemoryState] = useState<MemoryState | null>(null)
  const { showToast } = useToast()

  useEffect(() => {
    if (externalOpen !== undefined) {
      setOpen(externalOpen)
    }
  }, [externalOpen])

  const handleOpenChange = (newOpen: boolean) => {
    setOpen(newOpen)
    if (onOpenChange && newOpen !== externalOpen) {
      onOpenChange(newOpen)
    }
  }

  const loadOllamaModels = async (host: string, preferredConfig?: Config) => {
    setIsRefreshingModels(true)

    try {
      const result = await window.electronAPI.getOllamaModels(host)

      if (!result.success) {
        setModels([])
        setConnectionMessage(result.error || "Gagal mengambil model dari Ollama.")
        return
      }

      const nextModels = result.models || []
      setModels(nextModels)
      setConnectionMessage(
        nextModels.length > 0
          ? `Terhubung ke Ollama. ${nextModels.length} model lokal terdeteksi.`
          : "Terhubung ke Ollama, tetapi belum ada model yang terpasang."
      )

      const availableNames = new Set(nextModels.map((model) => model.name))
      const nextExtraction = preferredConfig?.extractionModel || extractionModel
      const nextSolution = preferredConfig?.solutionModel || solutionModel
      const nextDebugging = preferredConfig?.debuggingModel || debuggingModel
      const firstModel = nextModels[0]?.name || ""

      setExtractionModel(
        nextExtraction && availableNames.has(nextExtraction) ? nextExtraction : firstModel
      )
      setSolutionModel(
        nextSolution && availableNames.has(nextSolution) ? nextSolution : firstModel
      )
      setDebuggingModel(
        nextDebugging && availableNames.has(nextDebugging) ? nextDebugging : firstModel
      )
    } catch (error) {
      console.error("Failed to load Ollama models:", error)
      setModels([])
      setConnectionMessage("Gagal menghubungi Ollama. Pastikan service lokal sedang berjalan.")
    } finally {
      setIsRefreshingModels(false)
    }
  }

  useEffect(() => {
    if (!open) return

    setIsLoading(true)
    window.electronAPI
      .getConfig()
      .then(async (config: Config) => {
        const nextHost = config.ollamaHost || "http://localhost:11434"
        setOllamaHost(nextHost)
        setExtractionModel(config.extractionModel || "")
        setSolutionModel(config.solutionModel || "")
        setDebuggingModel(config.debuggingModel || "")
        const nextMemoryState = await window.electronAPI.getMemoryState()
        setMemoryState(nextMemoryState)
        return loadOllamaModels(nextHost, config)
      })
      .catch((error: unknown) => {
        console.error("Failed to load config:", error)
        showToast("Error", "Failed to load settings", "error")
      })
      .finally(() => {
        setIsLoading(false)
      })
  }, [open, showToast])

  const canSave = useMemo(() => {
    return Boolean(ollamaHost.trim() && extractionModel && solutionModel && debuggingModel)
  }, [debuggingModel, extractionModel, ollamaHost, solutionModel])

  const handleSave = async () => {
    if (!canSave) {
      showToast("Incomplete", "Pilih model dari Ollama lokal terlebih dahulu.", "neutral")
      return
    }

    setIsLoading(true)
    try {
      const result = await window.electronAPI.updateConfig({
        apiProvider: "ollama",
        apiKey: "",
        ollamaHost,
        extractionModel,
        solutionModel,
        debuggingModel
      })

      if (result) {
        showToast("Success", "Ollama settings saved successfully", "success")
        handleOpenChange(false)

        setTimeout(() => {
          window.location.reload()
        }, 1200)
      }
    } catch (error) {
      console.error("Failed to save settings:", error)
      showToast("Error", "Failed to save settings", "error")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="settings-dialog border border-white/10 bg-[rgba(5,10,20,0.94)] text-white"
        style={{
          position: "fixed",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: "min(860px, 96vw)",
          maxHeight: "90vh",
          overflowY: "auto",
          zIndex: 9999,
          margin: 0,
          padding: "24px",
          transition: "opacity 0.25s ease, transform 0.25s ease",
          animation: "fadeIn 0.25s ease forwards",
          opacity: 0.98
        }}
      >
        <DialogHeader>
          <DialogTitle className="text-2xl tracking-tight">Ollama Settings</DialogTitle>
          <DialogDescription className="max-w-2xl text-white/70">
            Aplikasi sekarang hanya memakai Ollama. Pilih model langsung dari yang tersedia
            di mesin lokal Anda, tanpa input nama model manual.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          <div className="rounded-[1.5rem] border border-white/10 bg-white/[0.03] p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
              <div className="flex-1 space-y-2">
                <label className="app-section-title text-white" htmlFor="ollamaHost">
                  Ollama Host
                </label>
                <Input
                  id="ollamaHost"
                  value={ollamaHost}
                  onChange={(e) => setOllamaHost(e.target.value)}
                  placeholder="http://localhost:11434"
                  className="h-11 rounded-2xl border-white/10 bg-black/50 text-white"
                />
                <p className="text-xs text-white/55">
                  Gunakan host Ollama lokal Anda. Default-nya{" "}
                  <span className="font-mono">http://localhost:11434</span>.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-2xl border-white/10 bg-white/[0.03] text-white hover:bg-white/5"
                onClick={() => loadOllamaModels(ollamaHost)}
                disabled={isRefreshingModels}
              >
                {isRefreshingModels ? "Refreshing..." : "Refresh Models"}
              </Button>
            </div>

            <div className="mt-4 rounded-2xl border border-white/10 bg-black/25 px-4 py-3 text-sm text-white/75">
              {connectionMessage || "Periksa koneksi ke Ollama untuk memuat model lokal."}
            </div>
          </div>

          <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
            <div className="space-y-4 rounded-[1.5rem] border border-white/10 bg-white/[0.03] p-5">
              <div>
                <p className="app-section-title text-white">Installed Local Models</p>
                <p className="mt-2 text-sm text-white/60">
                  Daftar ini diambil langsung dari Ollama lokal Anda.
                </p>
              </div>

              {models.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/10 bg-black/20 p-5 text-sm text-white/60">
                  Belum ada model yang terbaca. Jalankan Ollama lalu install model, misalnya{" "}
                  <span className="ml-1 font-mono text-white/85">
                    ollama pull llama3.2-vision:11b
                  </span>
                  .
                </div>
              ) : (
                <div className="grid gap-3">
                  {models.map((model) => (
                    <div
                      key={model.name}
                      className="rounded-2xl border border-white/8 bg-black/20 px-4 py-3"
                    >
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                        <p className="font-medium text-white">{model.name}</p>
                        <p className="text-xs text-white/45">{formatModelMeta(model)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-4 rounded-[1.5rem] border border-white/10 bg-white/[0.03] p-5">
              <div>
                <p className="app-section-title text-white">Model Selection</p>
                <p className="mt-2 text-sm text-white/60">
                  Setiap tahap memakai model lokal yang dipilih dari daftar Ollama Anda.
                </p>
              </div>

              {MODEL_FIELDS.map((field) => {
                const value =
                  field.key === "extractionModel"
                    ? extractionModel
                    : field.key === "solutionModel"
                      ? solutionModel
                      : debuggingModel

                const setValue =
                  field.key === "extractionModel"
                    ? setExtractionModel
                    : field.key === "solutionModel"
                      ? setSolutionModel
                      : setDebuggingModel

                return (
                  <div key={field.key} className="rounded-2xl border border-white/8 bg-black/20 p-4">
                    <label className="mb-1 block text-sm font-medium text-white">{field.title}</label>
                    <p className="mb-3 text-xs text-white/55">{field.description}</p>
                    <select
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                      className="w-full rounded-2xl border border-white/10 bg-black/60 px-4 py-3 text-sm text-white outline-none"
                      disabled={models.length === 0}
                    >
                      <option value="" disabled>
                        {models.length === 0 ? "No local model available" : "Choose a local model"}
                      </option>
                      {models.map((model) => (
                        <option key={model.name} value={model.name}>
                          {model.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="rounded-[1.5rem] border border-white/10 bg-white/[0.03] p-5">
            <p className="app-section-title text-white">Keyboard Shortcuts</p>
            <div className="mt-4 grid grid-cols-1 gap-y-3 text-xs sm:grid-cols-2 sm:gap-x-6">
              <div className="text-white/70">Toggle Visibility</div>
              <div className="font-mono text-white/90">Ctrl+B / Cmd+B</div>
              <div className="text-white/70">Focus App</div>
              <div className="font-mono text-white/90">Ctrl+W / Cmd+W</div>
              <div className="text-white/70">Take Screenshot</div>
              <div className="font-mono text-white/90">Ctrl+H / Cmd+H</div>
              <div className="text-white/70">Process Screenshots</div>
              <div className="font-mono text-white/90">Ctrl+Enter / Cmd+Enter</div>
              <div className="text-white/70">Clear Text Input</div>
              <div className="font-mono text-white/90">Ctrl+Backspace / Cmd+Backspace</div>
              <div className="text-white/70">Delete All Screenshots</div>
              <div className="font-mono text-white/90">Ctrl+Shift+L / Cmd+Shift+L</div>
              <div className="text-white/70">Terminate Processing</div>
              <div className="font-mono text-white/90">Ctrl+. / Cmd+.</div>
              <div className="text-white/70">Reset View</div>
              <div className="font-mono text-white/90">Ctrl+R / Cmd+R</div>
            </div>
          </div>

          <div className="rounded-[1.5rem] border border-white/10 bg-white/[0.03] p-5">
            <p className="app-section-title text-white">Personal Memory</p>
            <p className="mt-2 text-sm text-white/60">
              Ringkasan ini dibuat otomatis dari interaksi yang tersimpan lokal di perangkat Anda.
            </p>

            <div className="mt-4 rounded-2xl border border-white/10 bg-black/25 p-4 text-sm text-white/75">
              {memoryState?.longTermSummary || "Belum ada cukup histori untuk membentuk memori jangka panjang."}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/8 bg-black/20 p-4 text-sm text-white/75">
                <div className="text-white/45">Preferred language</div>
                <div className="mt-1 font-medium text-white">
                  {memoryState?.preferences.preferredLanguage || "Belum terdeteksi"}
                </div>
              </div>
              <div className="rounded-2xl border border-white/8 bg-black/20 p-4 text-sm text-white/75">
                <div className="text-white/45">Explanation style</div>
                <div className="mt-1 font-medium capitalize text-white">
                  {memoryState?.preferences.explanationStyle || "balanced"}
                </div>
              </div>
              <div className="rounded-2xl border border-white/8 bg-black/20 p-4 text-sm text-white/75">
                <div className="text-white/45">Input style</div>
                <div className="mt-1 font-medium capitalize text-white">
                  {memoryState?.preferences.inputStyle || "mixed"}
                </div>
              </div>
              <div className="rounded-2xl border border-white/8 bg-black/20 p-4 text-sm text-white/75">
                <div className="text-white/45">History entries</div>
                <div className="mt-1 font-medium text-white">
                  {memoryState?.history.length || 0}
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {(memoryState?.preferences.responseTraits || []).map((trait) => (
                <span
                  key={trait}
                  className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/75"
                >
                  {trait}
                </span>
              ))}
              {(memoryState?.preferences.commonTopics || []).map((topic) => (
                <span
                  key={topic}
                  className="rounded-full border border-cyan-200/15 bg-cyan-200/10 px-3 py-1 text-xs text-cyan-100"
                >
                  {topic}
                </span>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter className="flex justify-between sm:justify-between">
          <Button
            variant="outline"
            onClick={() => handleOpenChange(false)}
            className="h-11 rounded-2xl border-white/10 bg-white/[0.03] text-white hover:bg-white/5"
          >
            Cancel
          </Button>
          <Button
            className="h-11 rounded-2xl bg-white px-5 text-black transition-colors hover:bg-cyan-50"
            onClick={handleSave}
            disabled={isLoading || !canSave}
          >
            {isLoading ? "Saving..." : "Save Settings"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
