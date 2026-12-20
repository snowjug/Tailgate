import type { Domain } from "../types";

const DOMAIN_LABEL: Record<Domain, string> = {
  ecommerce: "E-commerce",
  ticketing: "Ticket booking",
  devops: "DevOps",
  banking: "Banking",
  logistics: "Logistics",
};

const OPERATION_NAME: Record<Domain, string> = {
  ecommerce: "Operation Flash Sale",
  ticketing: "The reservation dilemma",
  devops: "The release gauntlet",
  banking: "The midnight settlement",
  logistics: "The last pallet",
};

export function operationName(domain: string): string {
  return domain in OPERATION_NAME
    ? OPERATION_NAME[domain as Domain]
    : sentence(domain);
}

export function domainLabel(domain: string): string {
  return domain in DOMAIN_LABEL
    ? DOMAIN_LABEL[domain as Domain]
    : sentence(domain);
}

export function sentence(text: string): string {
  const trimmed = text.trim();
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function countermeasureLabel(id: string): string {
  return id.replaceAll("_", " ");
}

export function failureClassLabel(id: string): string {
  return sentence(id.replaceAll("-", " "));
}
