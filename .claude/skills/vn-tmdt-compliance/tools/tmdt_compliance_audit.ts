import fs from "node:fs";
import path from "node:path";

export interface LegalEntityProfile {
  name: string;
  taxCode: string;
  address: string;
  representative: string;
  email: string;
  phone: string;
}

export interface MandatoryPolicyLinks {
  privacyUrl: string;
  complaintUrl: string;
  pricingUrl: string;
  paymentUrl: string;
  serviceConditionsUrl: string;
  refundTerminationUrl: string;
  rightsObligationsUrl: string;
}

export interface TmdtComplianceChecklist {
  article4FooterComplete: boolean;
  article5PrivacyDeletionFlow: boolean;
  article6RightsAndObligationsPublished: boolean;
  article7ComplaintSlaDefined: boolean;
  article8VatInclusivePricing: boolean;
  article12CheckoutConsentCheckbox: boolean;
}

export function evaluateComplianceChecklist(
  entity: Partial<LegalEntityProfile>,
  policies: Partial<MandatoryPolicyLinks>,
  hasCheckoutCheckbox: boolean
): TmdtComplianceChecklist {
  const article4FooterComplete = Boolean(
    entity.name && entity.taxCode && entity.address && entity.representative && entity.email && entity.phone
  );
  const article6RightsAndObligationsPublished = Boolean(policies.rightsObligationsUrl);
  return {
    article4FooterComplete,
    article5PrivacyDeletionFlow: Boolean(policies.privacyUrl),
    article6RightsAndObligationsPublished,
    article7ComplaintSlaDefined: Boolean(policies.complaintUrl),
    article8VatInclusivePricing: Boolean(policies.pricingUrl),
    article12CheckoutConsentCheckbox: hasCheckoutCheckbox,
  };
}

function main(): void {
  const profileArg = process.argv[2];
  if (!profileArg) {
    console.log("Usage: node tmdt_compliance_audit.ts <tmdt-profile.json>");
    return;
  }
  const raw = fs.readFileSync(path.resolve(profileArg), "utf8");
  const data = JSON.parse(raw) as {
    company?: Partial<LegalEntityProfile>;
    policies?: Partial<MandatoryPolicyLinks>;
    platform?: { checkoutCheckboxRequired?: boolean };
  };
  const result = evaluateComplianceChecklist(
    data.company ?? {},
    data.policies ?? {},
    Boolean(data.platform?.checkoutCheckboxRequired)
  );
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && process.argv[1].endsWith("tmdt_compliance_audit.ts")) {
  main();
}
