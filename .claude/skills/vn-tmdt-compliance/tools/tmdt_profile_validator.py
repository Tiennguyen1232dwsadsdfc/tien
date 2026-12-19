#!/usr/bin/env python3
"""Validator for Vietnam E-Commerce compliance profile JSON (Decree 248/2026/ND-CP & Law 2025)."""

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List

REQUIRED_SECTIONS: Dict[str, List[str]] = {
    "company": ["name", "taxCode", "address", "representative", "email", "phone"],
    "platform": ["domain", "platformType", "checkoutCheckboxRequired"],
    "policies": [
        "privacyUrl",
        "complaintUrl",
        "pricingUrl",
        "paymentUrl",
        "serviceConditionsUrl",
        "refundTerminationUrl",
        "rightsObligationsUrl",
    ],
}


def validate_profile(profile: Dict[str, Any]) -> Dict[str, Any]:
    """Validate required legal entity, platform, and mandatory policy URL fields."""
    missing: List[str] = []
    warnings: List[str] = []

    for section, fields in REQUIRED_SECTIONS.items():
        section_obj = profile.get(section)
        if not isinstance(section_obj, dict):
            missing.append(f"{section}.*")
            continue
        for field in fields:
            val = section_obj.get(field)
            if val is None or (isinstance(val, str) and not val.strip()):
                missing.append(f"{section}.{field}")

    platform = profile.get("platform", {})
    if isinstance(platform, dict) and platform.get("checkoutCheckboxRequired") is not True:
        warnings.append("Article 12 Law on E-Commerce 2025 requires checkout review + consent checkbox.")

    return {
        "valid": len(missing) == 0,
        "missingFields": missing,
        "warnings": warnings,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate VN TMDT compliance profile JSON")
    parser.add_argument("profile", help="Path to tmdt-profile.json")
    args = parser.parse_args()

    path = Path(args.profile)
    if not path.exists():
        print(f"File not found: {path}", file=sys.stderr)
        return 1

    data = json.loads(path.read_text(encoding="utf-8"))
    report = validate_profile(data)
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0 if report["valid"] else 2


if __name__ == "__main__":
    sys.exit(main())
