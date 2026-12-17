// Step 0 throwaway check: do the crypto pieces HomeKit pairing relies on work on
// this Node? Pairing itself needs a phone and cannot be tried here, so this
// runs each primitive the way hap-nodejs's HAPServer uses it, locally, with
// throwaway values that are never printed.
//
// Run (from homekit/): node trial/crypto-check.ts
// Not part of the real service; delete once Step 2 exists.

import { randomBytes } from "node:crypto";

import { SRP, SrpClient, SrpServer } from "fast-srp-hap";
import nacl from "tweetnacl";
// Deep import of hap-nodejs internals (the package has no "exports" map, so this resolves).
import * as hapCrypto from "hap-nodejs/dist/lib/util/hapCrypto.js";

let failures = 0;
function check(name: string, ok: boolean): void {
  if (!ok) failures++;
  process.stdout.write(`${ok ? "PASS" : "FAIL"}  ${name}\n`);
}

// 1. SRP-6a pair-setup (M1-M4), with the params, identity and key size HAPServer uses.
{
  const code = Buffer.from("000-00-000".replace(/0/g, () => String(randomBytes(1)[0]! % 10)));
  const salt = randomBytes(16);
  const identity = Buffer.from("Pair-Setup");
  const server = new SrpServer(SRP.params.hap, salt, identity, code, await SRP.genKey(32));
  const client = new SrpClient(SRP.params.hap, salt, identity, code, await SRP.genKey(32), true);
  const B = server.computeB();
  client.setB(B);
  server.setA(client.computeA());
  let m1ok = true;
  try {
    server.checkM1(client.computeM1());
  } catch {
    m1ok = false;
  }
  check("SRP: server accepts the client's proof (M1)", m1ok);
  let m2ok = true;
  try {
    client.checkM2(server.computeM2());
  } catch {
    m2ok = false;
  }
  check("SRP: client accepts the server's proof (M2)", m2ok);
  check("SRP: both sides derive the same session key", server.computeK().equals(client.computeK()));

  const wrongCode = Buffer.from(code);
  wrongCode[wrongCode.length - 1] = 0x30 + ((wrongCode[wrongCode.length - 1]! - 0x30 + 1) % 10); // last digit + 1
  const wrong = new SrpClient(SRP.params.hap, salt, identity, wrongCode, await SRP.genKey(32), true);
  const server2 = new SrpServer(SRP.params.hap, salt, identity, code, await SRP.genKey(32));
  wrong.setB(server2.computeB());
  server2.setA(wrong.computeA());
  let rejected = false;
  try {
    server2.checkM1(wrong.computeM1());
  } catch {
    rejected = true;
  }
  check("SRP: a wrong setup code is rejected", rejected);
}

// 2. HKDF-SHA512 as used to derive pairing and session keys.
{
  const k1 = hapCrypto.HKDF("sha512", Buffer.from("Pair-Setup-Encrypt-Salt"), randomBytes(64), Buffer.from("Pair-Setup-Encrypt-Info"), 32);
  check("HKDF-SHA512: 32-byte key", k1.length === 32);
}

// 3. ChaCha20-Poly1305 seal/open, and tamper detection.
{
  const key = randomBytes(32);
  const nonce = Buffer.concat([Buffer.alloc(4), Buffer.from("PS-Msg05")]);
  const plain = Buffer.from("living frame trial payload");
  const sealed = hapCrypto.chacha20_poly1305_encryptAndSeal(key, nonce, null, plain);
  const opened = hapCrypto.chacha20_poly1305_decryptAndVerify(key, nonce, null, sealed.ciphertext, sealed.authTag);
  check("ChaCha20-Poly1305: round trip", opened.equals(plain));
  const tampered = Buffer.from(sealed.ciphertext);
  tampered[0] = tampered[0]! ^ 1;
  let caught = false;
  try {
    hapCrypto.chacha20_poly1305_decryptAndVerify(key, nonce, null, tampered, sealed.authTag);
  } catch {
    caught = true;
  }
  check("ChaCha20-Poly1305: tampered ciphertext is rejected", caught);
}

// 4. X25519 (pair-verify key agreement) and Ed25519 (long-term identity signatures).
{
  const a = hapCrypto.generateCurve25519KeyPair();
  const b = hapCrypto.generateCurve25519KeyPair();
  const s1 = hapCrypto.generateCurve25519SharedSecKey(a.secretKey, b.publicKey);
  const s2 = hapCrypto.generateCurve25519SharedSecKey(b.secretKey, a.publicKey);
  check("X25519: both sides agree", Buffer.from(s1).equals(Buffer.from(s2)));
  const kp = nacl.sign.keyPair();
  const msg = randomBytes(64);
  const sig = nacl.sign.detached(msg, kp.secretKey);
  check("Ed25519: signature verifies", nacl.sign.detached.verify(msg, sig, kp.publicKey));
  msg[0] = msg[0]! ^ 1;
  check("Ed25519: altered message fails", !nacl.sign.detached.verify(msg, sig, kp.publicKey));
}

process.stdout.write(failures === 0 ? "all crypto checks passed\n" : `${failures} crypto check(s) FAILED\n`);
process.exitCode = failures === 0 ? 0 : 1;
