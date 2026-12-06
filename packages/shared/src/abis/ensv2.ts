import { parseAbi, type Abi } from 'viem';

/**
 * Verified Ethereum Sepolia ENSv2 contract ABIs extracted from `@ensdomains/cli`
 * and verified directly against live Sepolia deployments (Chain ID 11155111).
 */

export const ENSV2_ADMIN_ROLE_BITMAP = BigInt(
  '0x1111111111111111111111111111111111111111111111111111111111111111',
);

export const ENSV2_MAX_EXPIRY = (1n << 64n) - 1n;

export const ENSV2_ETH_REGISTRAR_ABI = [
  {
    name: 'ETH_REGISTRY',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    name: 'MIN_COMMITMENT_AGE',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    name: 'isAvailable',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'label', type: 'string' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    name: 'getRegisterPrice',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'label', type: 'string' },
      { name: 'duration', type: 'uint64' },
      { name: 'paymentToken', type: 'address' },
    ],
    outputs: [
      { name: 'base', type: 'uint256' },
      { name: 'premium', type: 'uint256' },
    ],
  },
  {
    name: 'makeCommitment',
    type: 'function',
    stateMutability: 'pure',
    inputs: [
      { name: 'label', type: 'string' },
      { name: 'owner', type: 'address' },
      { name: 'secret', type: 'bytes32' },
      { name: 'subregistry', type: 'address' },
      { name: 'resolver', type: 'address' },
      { name: 'duration', type: 'uint64' },
      { name: 'referrer', type: 'bytes32' },
    ],
    outputs: [{ name: '', type: 'bytes32' }],
  },
  {
    name: 'commit',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'commitment', type: 'bytes32' }],
    outputs: [],
  },
  {
    name: 'register',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'label', type: 'string' },
      { name: 'owner', type: 'address' },
      { name: 'secret', type: 'bytes32' },
      { name: 'subregistry', type: 'address' },
      { name: 'resolver', type: 'address' },
      { name: 'duration', type: 'uint64' },
      { name: 'paymentToken', type: 'address' },
      { name: 'referrer', type: 'bytes32' },
    ],
    outputs: [{ name: 'tokenId', type: 'uint256' }],
  },
] as const satisfies Abi;

export const ENSV2_MOCK_USDC_ABI = parseAbi([
  'function decimals() view returns (uint8)',
  'function balanceOf(address owner) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function mint(address to, uint256 amount)',
]);

export const ENSV2_VERIFIABLE_FACTORY_ABI = parseAbi([
  'function proxyLogic() external view returns (address)',
  'function deployProxy(address implementation, uint256 salt, bytes data) external returns (address)',
]);

export const ENSV2_PERMISSIONED_REGISTRY_ABI = parseAbi([
  'function initialize((address account, uint256 roleBitmap)[] grants) external',
  'function getState(uint256 anyId) external view returns ((uint8 status, uint64 expiry, address latestOwner, uint256 tokenId, uint256 resource))',
  'function getSubregistry(string label) external view returns (address)',
  'function findOwner(string label) external view returns (address)',
  'function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expires) external returns (uint256 tokenId)',
  'function ownerOf(uint256 tokenId) external view returns (address)',
  'function setResolver(uint256 anyId, address resolver) external',
  'function setSubregistry(uint256 tokenId, address registry) external',
  'function grantRoles(uint256 resource, uint256 roleBitmap, address account) external',
  'function revokeRoles(uint256 resource, uint256 roleBitmap, address account) external',
]);

export const ENSV2_OWNED_RESOLVER_ABI = parseAbi([
  'function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls) external',
  'function supportsInterface(bytes4 interfaceId) external view returns (bool)',
  'function setAddress(bytes name, uint256 coinType, bytes addressBytes) external',
  'function setText(bytes name, string key, string value) external',
  'function setContenthash(bytes name, bytes hash) external',
  'function text(bytes32 node, string key) external view returns (string)',
  'function multicall(bytes[] data) external returns (bytes[] results)',
]);

export const ENSV2_UNIVERSAL_RESOLVER_ABI = parseAbi([
  'function isENSv2() external view returns (bool)',
  'function ROOT_REGISTRY() external view returns (address)',
  'function findResolver(bytes name) external view returns (address resolver, bytes32 node, uint256 offset)',
]);

/** ENSIP-28 EIP-712 cross-chain account ownership consent typed data definition. */
export const ENSIP28_CONSENT_TYPES = {
  AccountConsent: [
    { name: 'ensName', type: 'string' },
    { name: 'chainId', type: 'uint256' },
    { name: 'account', type: 'address' },
    { name: 'hederaAccountId', type: 'string' },
    { name: 'expiresAt', type: 'uint64' },
  ],
} as const;
