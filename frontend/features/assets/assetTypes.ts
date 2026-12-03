export const TYPES = ["Text", "Integer", "Bool", "Credential", "Secret"];
export const SECRET_TYPES = new Set(["Credential", "Secret"]);

/** Pengganti nilai rahasia di layar. Panjangnya tetap, supaya panjang aslinya pun tidak terbaca. */
export const MASK = "••••••••";
