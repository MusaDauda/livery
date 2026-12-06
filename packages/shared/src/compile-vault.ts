import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Abi, Hex } from 'viem';

interface SolcError {
  severity: 'error' | 'warning' | 'info';
  formattedMessage: string;
}

interface SolcOutput {
  errors?: SolcError[];
  contracts?: Record<
    string,
    Record<
      string,
      {
        abi: Abi;
        evm: {
          bytecode: {
            object: string;
          };
        };
      }
    >
  >;
}

export interface CompiledVaultArtifact {
  contractName: 'LiverySettlementVault';
  abi: Abi;
  bytecode: Hex;
  warnings: string[];
}

/**
 * Compiles `contracts/LiverySettlementVault.sol` in-process using pinned `solc@0.8.39`
 * targeting Cancun EVM (`Base Sepolia` compatible). Requires zero external `forge` CLI.
 */
export function compileLiverySettlementVault(
  contractPath = path.resolve(process.cwd(), 'contracts/LiverySettlementVault.sol'),
): CompiledVaultArtifact {
  const require = createRequire(import.meta.url);
  const solc = require('solc') as { compile: (input: string) => string };
  const source = readFileSync(contractPath, 'utf8');

  const input = {
    language: 'Solidity',
    sources: {
      'LiverySettlementVault.sol': { content: source },
    },
    settings: {
      evmVersion: 'cancun',
      optimizer: { enabled: true, runs: 200 },
      outputSelection: {
        '*': {
          '*': ['abi', 'evm.bytecode.object'],
        },
      },
    },
  };

  const output = JSON.parse(solc.compile(JSON.stringify(input))) as SolcOutput;
  const errors = (output.errors ?? []).filter((e) => e.severity === 'error');
  if (errors.length > 0) {
    throw new Error(
      `Solidity compilation failed:\n${errors.map((e) => e.formattedMessage).join('\n')}`,
    );
  }

  const warnings = (output.errors ?? [])
    .filter((e) => e.severity === 'warning')
    .map((e) => e.formattedMessage);

  const compiled = output.contracts?.['LiverySettlementVault.sol']?.LiverySettlementVault;
  const rawBytecode = compiled?.evm?.bytecode?.object;
  if (!compiled || !rawBytecode || rawBytecode.length === 0) {
    throw new Error('Compiled LiverySettlementVault artifact is missing bytecode');
  }

  return {
    contractName: 'LiverySettlementVault',
    abi: compiled.abi,
    bytecode: (rawBytecode.startsWith('0x') ? rawBytecode : `0x${rawBytecode}`) as Hex,
    warnings,
  };
}
