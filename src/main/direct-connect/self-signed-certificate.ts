import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";

const ECDSA_WITH_SHA256 = der(0x30, der(0x06, Buffer.from("2a8648ce3d040302", "hex")));
const NAME = der(
  0x30,
  der(0x31, der(0x30, der(0x06, Buffer.from("550403", "hex")), der(0x0c, Buffer.from("BrewBot")))),
);
const VALIDITY = der(0x30, der(0x17, Buffer.from("250101000000Z")), der(0x18, Buffer.from("99991231235959Z")));

export interface SelfSignedCertificate {
  certificate: string;
  privateKey: string;
}

export function createSelfSignedCertificate(): SelfSignedCertificate {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const signed = der(
    0x30,
    der(0xa0, der(0x02, Buffer.from([2]))),
    der(0x02, Buffer.from([1]), randomBytes(15)),
    ECDSA_WITH_SHA256,
    NAME,
    VALIDITY,
    NAME,
    publicKey.export({ type: "spki", format: "der" }),
  );
  const certificate = der(
    0x30,
    signed,
    ECDSA_WITH_SHA256,
    der(0x03, Buffer.from([0]), sign("sha256", signed, privateKey)),
  );
  const lines = certificate.toString("base64").match(/.{1,64}/gu) ?? [];
  return {
    certificate: `-----BEGIN CERTIFICATE-----\n${lines.join("\n")}\n-----END CERTIFICATE-----\n`,
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  };
}

export function certificatePin(certificate: Buffer): string {
  return createHash("sha256").update(certificate).digest("base64url");
}

function der(tag: number, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts);
  const length =
    body.length < 0x80
      ? [body.length]
      : body.length < 0x100
        ? [0x81, body.length]
        : [0x82, body.length >> 8, body.length & 0xff];
  return Buffer.concat([Buffer.from([tag, ...length]), body]);
}
