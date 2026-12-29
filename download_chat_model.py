"""Download the optional Qwen chat model entirely into the app folder."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
os.environ["HF_HOME"] = str(ROOT / "model_cache")
os.environ["HF_HUB_DISABLE_XET"] = "1"
from huggingface_hub import snapshot_download

target = ROOT / "models" / "qwen2.5-0.5b-instruct"
snapshot_download(
    repo_id="Qwen/Qwen2.5-0.5B-Instruct",
    local_dir=str(target),
    allow_patterns=["config.json", "generation_config.json", "model.safetensors",
                    "tokenizer.json", "tokenizer_config.json", "vocab.json", "merges.txt",
                    "special_tokens_map.json"],
)
(target / ".ready").write_text("Qwen/Qwen2.5-0.5B-Instruct", encoding="utf-8")
print("Chat model saved to", target)
