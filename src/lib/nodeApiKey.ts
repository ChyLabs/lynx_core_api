import appConfig from "@/config";
import crypto from "crypto";

const IV_LENGTH = 16;

export const encryptNodeKey = (value: string): string => {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(
        "aes-256-cbc",
        Buffer.from(appConfig.API_KEY_SECRET, "hex"),
        iv
    );

    let encrypted = cipher.update(value, "utf8", "base64");
    encrypted += cipher.final("base64");

    const payload = {
        iv: iv.toString("base64"),
        data: encrypted,
    };

    return Buffer.from(JSON.stringify(payload)).toString("base64");
}


export const decryptNodeKey = (token: string): string | null => {
    try {
        const decoded = Buffer.from(token, "base64").toString("utf8");
        const { iv, data } = JSON.parse(decoded);

        const decipher = crypto.createDecipheriv(
            "aes-256-cbc",
            Buffer.from(appConfig.API_KEY_SECRET, "hex"),
            Buffer.from(iv, "base64")
        );

        let decrypted = decipher.update(data, "base64", "utf8");
        decrypted += decipher.final("utf8");

        return decrypted;
    } catch {
        return null;
    }
}


export const generateNodeApiKey = (): string => {
    return crypto.randomBytes(32).toString("hex");
}
