# Research pass — late 2026

- **Date:** 2026-11-29
- **Method:** five parallel research streams, primary sources only (official docs,
  project repos, kernel docs, vendor docs) fetched 2026-11-29. Every claim below
  carries a source URL.
- **Goal:** keep the registry cutting-edge while staying lightweight (no new
  runtime dependencies) and useful for AI/computer professionals.
- **Outcome:** registry re-validated and corrected; **46 options, 17 applyable**.
  See `CHANGELOG.md` → "Unreleased — research pass (2026-11)".

## What changed

| Area | Change |
|---|---|
| llama.cpp | Default port **8080 → 9931** in runtime detection. `llama-ctx-size` made **advisory** (default is `0` = the model's trained context). `flash-attention` re-cited; note the `on\|off\|auto` enum (default `auto`). Added `llama-cache-reuse`, `llama-metrics`. |
| Ollama | `ollama-context-length` made **advisory** (default is VRAM-tiered 4k/32k/256k). Added `ollama-no-cloud`, `ollama-load-timeout`. All Ollama source URLs fixed (old `github.com/.../docs/faq.md` 404s). |
| vLLM / SGLang / TRT-LLM | `vllm-attention-backend` reworded (`VLLM_ATTENTION_BACKEND` does not exist; it is the `--attention-backend` flag). Sources moved to the current docs paths. Added `pytorch-alloc-conf`. |
| Hardware / OS | `nvfp4-blackwell`, `rocm-backend`, `numa-binding`, `mlock`, `zram`, `disk-swap`, `metal-mlx`, `qnn-npu`, `mig-inference-sizing`, `openvino-backend`, `arm64-native-builds` updated. |
| MCP | `server.json` already current. Added `idempotentHint` to the read-only tools. Documented the SDK v2 migration decision (below). |

## Key facts by area

### Ollama
- `OLLAMA_CONTEXT_LENGTH` default is **tiered by VRAM** (~4k `<24 GiB`, 32k `24–48 GiB`, 256k `≥48 GiB`); docs recommend ≥64k for agents/coding. — https://docs.ollama.com/context-length
- `OLLAMA_FLASH_ATTENTION` default off but auto-enabled where supported; `OLLAMA_KV_CACHE_TYPE` default `f16` (`q8_0` ≈ ½ memory, `q4_0` ≈ ¼, global, requires FA). — https://docs.ollama.com/faq
- `OLLAMA_MAX_QUEUE` 512; `OLLAMA_KEEP_ALIVE` 5m; `OLLAMA_MAX_LOADED_MODELS` = 3×GPUs (or 3 CPU); `OLLAMA_NUM_PARALLEL` default 1 (non-MLX) / auto 1-8 (MLX). — https://docs.ollama.com/faq
- Removed: `OLLAMA_MAX_VRAM`, `OLLAMA_INTEL_GPU`, `OLLAMA_MULTIUSER_CACHE`. — https://github.com/ollama/ollama/blob/main/envconfig/config.go
- Engine change: GGUF now runs on upstream `llama-server`, safetensors on **MLX**. — https://github.com/ollama/ollama/commit/9db4bdbad6a4981ad761aa2b603e69e8fb83212c

### llama.cpp
- `--ctx-size` default **0** (= model's trained context); `--batch-size` 2048; `--ubatch-size` 512; `--gpu-layers` **auto** with `--fit` on by default; `--flash-attn` enum `auto`. — https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md
- `--mlock`/`--no-mmap`/`--dio` removed (b10875) → `LLAMA_ARG_LOAD_MODE`. — https://github.com/ggml-org/llama.cpp/releases/tag/b10875
- New: `LLAMA_ARG_CACHE_REUSE`, MoE CPU offload (`LLAMA_ARG_N_CPU_MOE`/`CPU_MOE`, `MOE_CACHE_MIB`), `LLAMA_ARG_N_PARALLEL`, `LLAMA_ARG_ENDPOINT_METRICS`, `LLAMA_ARG_NUMA`, spec-decode overhaul (`--spec-*`). — server README
- **Default port 9931.** — https://github.com/ggml-org/llama.cpp/pull/30159
- KV types now include `bf16`, `f8_e4m3`. — server README

### vLLM / SGLang / TensorRT-LLM
- Almost every lever is a **CLI flag / config**, not an env var → advisory, not `applyOp`. — https://docs.vllm.ai/en/latest/configuration/engine_args.html
- `VLLM_ATTENTION_BACKEND` does not exist; `enable_prefix_caching` defaults **True**; `gpu_memory_utilization` best left unset (extensible KV cache); `--kv-cache-dtype`/`--kv-offloading-size` are CLI. — https://docs.vllm.ai/en/latest/configuration/env_vars.html
- Only new env-expressible lever: `VLLM_CPU_KVCACHE_SPACE` (CPU backend). Avoid `fastokens`/ModelOpt/`--enable-torch-compile`. — https://docs.vllm.ai/en/latest/configuration/env_vars.html
- TRT-LLM perf is config/YAML, not env; NVFP4 KV is sm100/103-gated and needs offline ModelOpt quant. — https://nvidia.github.io/TensorRT-LLM/features/quantization.html

### Hardware / OS / quantization / caching
- NVFP4/MXFP4 are **checkpoint formats**, not host toggles; ~3.5× vs FP16 is vendor-reported. — https://developer.nvidia.com/blog/introducing-nvfp4-for-efficient-and-accurate-low-precision-inference/
- UMA (DGX Spark / Strix Halo): `cudaMemGetInfo`/`nvidia-smi` **under-report** allocatable memory (swap is reclaimable; iGPU reports "Not Supported"). — https://docs.nvidia.com/dgx/dgx-spark/known-issues.html
- OS levers are privileged and stay advisory: THP, CPU governor, `numa_balancing`, `swappiness>100` with zram, IRQ affinity, GPU persistence/power/ECC, MIG (not persistent on Hopper+). — https://docs.kernel.org/admin-guide/pm/cpufreq.html
- KV tiering: LMCache / SGLang HiCache (L2 is instance-private) / NVIDIA Dynamo / Mooncake — all heavy, advisory only. — https://docs.lmcache.ai/
- User-space GPU-memory lever: `PYTORCH_ALLOC_CONF=expandable_segments:True`. — https://docs.pytorch.org/docs/2.15/notes/cuda.html

### MCP ecosystem
- Current protocol revision is **`2026-07-28`**; the previous is `2025-11-25`. `2025-12-11` is the **registry `server.json` schema** date, not a protocol revision. — https://modelcontextprotocol.io/specification/versioning
- Our SDK `@modelcontextprotocol/sdk` `1.32.2` is the **last v1 release**; v1 implements `2025-11-25` only. `2026-07-28` (stateless `server/discover`, per-request `_meta`, MRTR) requires **SDK v2** (`@modelcontextprotocol/server`, `zod ^4.2.0`, `serveStdio`). v1 EOL ≈ 2027-01-27. — https://github.com/modelcontextprotocol/typescript-sdk/blob/v1.x/README.md · https://ts.sdk.modelcontextprotocol.io/v2/migration/support-2026-07-28
- Our `server.json` (`$schema` `2025-12-11`) is **still current**; no change required. — https://modelcontextprotocol.io/registry/quickstart.md
- Tool names satisfy SEP-986; `outputSchema`/`structuredContent`/annotations are current. — https://modelcontextprotocol.io/specification/2026-07-28/server/tools.md

## Decision required

**MCP SDK v2 migration.** Moving to `2026-07-28` means switching to the v2
packages (`@modelcontextprotocol/server`), bumping **`zod` to `^4.2.0`**, and
using `serveStdio`. It is the only forward path (v1 is EOL soon) but is a real
dependency change with medium risk. Not done in this pass — see
`docs/handoff.md` → "Open decisions".

## Deliberately not added (would break "lightweight")

LMCache, Mooncake, NVIDIA Dynamo, SGLang HiCache, NIXL, ModelOpt,
`llm-compressor`, `amd-ttml`/`numactl`/`mig-parted`/DCGM, and any model-file
quantization tooling. These are surfaced as advisory pointers only; no new
runtime dependency was added.
