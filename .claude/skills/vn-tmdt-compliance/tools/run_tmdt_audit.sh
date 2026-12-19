#!/usr/bin/env bash
set -euo pipefail

TOOLS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CMD="${1:-help}"
shift || true

case "${CMD}" in
  validate)
    PROFILE="${1:?Provide path to tmdt-profile.json}"
    python "${TOOLS_DIR}/tmdt_profile_validator.py" "${PROFILE}"
    ;;
  audit)
    URL="${1:?Provide target website URL}"
    node "${TOOLS_DIR}/audit-live-site.cjs" "${URL}"
    ;;
  build-pdf)
    PROFILE="${1:?Provide path to tmdt-profile.json}"
    node "${TOOLS_DIR}/build-dossier-pdfs.cjs" "${PROFILE}"
    ;;
  *)
    echo "Usage: bash run_tmdt_audit.sh <validate PROFILE | audit URL | build-pdf PROFILE>"
    ;;
esac
