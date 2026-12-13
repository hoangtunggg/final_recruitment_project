#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

PYTHON="${E5_PYTHON:-python}"
PACKAGE="${E5_PACKAGE_DIR:-artifacts-e5/domain-v3}"
MODEL="${E5_MODEL_DIR:-artifacts-e5/pretrained}"
OUTPUT="${E5_OUTPUT_DIR:-$PACKAGE/gpu-runs}"
EVALUATION="${E5_DEV_EVALUATION:-artifacts-e5/data/dev.jsonl}"
CALIBRATION="${E5_CALIBRATION:-artifacts-e5/requirement-v1/calibration.json}"
mkdir -p "$OUTPUT"

"$PYTHON" e5_verify_gpu_package.py --model "$MODEL" --manifest "$PACKAGE/dataset-manifest.json" --output "$OUTPUT/gpu-environment.json"
if [[ -z "${E5_GPU_BATCH_SIZE:-}" ]]; then
  "$PYTHON" e5_gpu_probe.py --model "$MODEL" --output "$OUTPUT/gpu-probe.json" --max-length 192
  E5_GPU_BATCH_SIZE="$("$PYTHON" -c 'import json,sys;print(json.load(open(sys.argv[1]))["recommended_batch_size"])' "$OUTPUT/gpu-probe.json")"
fi

run_trial() {
  name="$1" train="$2" dev="$3"
  "$PYTHON" e5_train.py --model "$MODEL" --train "$train" --validation "$dev" \
    --output "$OUTPUT/$name" --max-groups 128 --max-validation 128 \
    --max-length 192 --batch-size "$E5_GPU_BATCH_SIZE" --epochs "${E5_EPOCHS:-5}" \
    --gradient-accumulation "${E5_GPU_ACCUMULATION:-2}" --patience "${E5_PATIENCE:-5}" \
    --learning-rate 1e-4 --margin .12 --mode lora8 --task-lambda .5 \
    --seed 42 --threads 2 --device cuda --mixed-precision "${E5_MIXED_PRECISION:-auto}" --resume \
    2>&1 | tee -a "$OUTPUT/$name-training.log"
  "$PYTHON" e5_evaluate.py --dataset "$EVALUATION" --model "$OUTPUT/$name" \
    --calibration "$CALIBRATION" --output "$OUTPUT/$name-dev.json" --threads 2 \
    2>&1 | tee -a "$OUTPUT/$name-evaluation.log"
  "$PYTHON" e5_grouped_calibrate.py --evaluation "$OUTPUT/$name-dev.json" --dataset "$EVALUATION" \
    --output "$OUTPUT/$name-grouped-calibration.json" --folds 8 --bootstrap 2000 \
    2>&1 | tee -a "$OUTPUT/$name-grouped-calibration.log"
}

if [[ "${E5_SKIP_T0:-0}" != "1" ]]; then
  "$PYTHON" e5_evaluate.py --dataset "$EVALUATION" --model "$MODEL" \
    --calibration "$CALIBRATION" --output "$OUTPUT/T0-dev.json" --threads 2 \
    2>&1 | tee -a "$OUTPUT/T0-evaluation.log"
  "$PYTHON" e5_grouped_calibrate.py --evaluation "$OUTPUT/T0-dev.json" --dataset "$EVALUATION" \
    --output "$OUTPUT/T0-grouped-calibration.json" --folds 8 --bootstrap 2000 \
    2>&1 | tee -a "$OUTPUT/T0-grouped-calibration.log"
fi
for trial in ${E5_TRIALS:-T1 T2 T3}; do
  case "$trial" in
    T1) run_trial T1 "$PACKAGE/document-train.jsonl" "$PACKAGE/document-dev.jsonl" ;;
    T2) run_trial T2 "$PACKAGE/requirement-train.jsonl" "$PACKAGE/requirement-dev.jsonl" ;;
    T3) run_trial T3 "$PACKAGE/multitask-train.jsonl" "$PACKAGE/multitask-dev.jsonl" ;;
    *) echo "Unsupported trial: $trial" >&2; exit 2 ;;
  esac
done

"$PYTHON" e5_compare_domain_trials.py \
  --trial T0="$OUTPUT/T0-dev.json" --trial T1="$OUTPUT/T1-dev.json" \
  --trial T2="$OUTPUT/T2-dev.json" --trial T3="$OUTPUT/T3-dev.json" \
  --output "$OUTPUT/selection.json" 2>&1 | tee "$OUTPUT/selection.log"
"$PYTHON" e5_compare_improvements.py --runs "$OUTPUT" --output "$OUTPUT/improvement-comparison.json" \
  2>&1 | tee "$OUTPUT/improvement-comparison.log"

echo "Development selection complete. Do not open locked-v8 until selection.json is frozen and reviewed."
