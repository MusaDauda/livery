import { parseAbi } from 'viem';

/**
 * Canonical ERC-8004 (Trustless Agents) Testnet Registry ABIs.
 * Verified against EIP-1967 proxies on Ethereum Sepolia (11155111):
 * - IdentityRegistry:   0x8004A818BFB912233c491871b3d84c89A494BD9e
 * - ReputationRegistry: 0x8004B663056A597Dffe9eCcC1965A193B7388713
 */

export const ERC8004_IDENTITY_REGISTRY_ABI = parseAbi([
  'function register() external returns (uint256 agentId)',
  'function register(string agentURI) external returns (uint256 agentId)',
  'function register(string agentURI, (string metadataKey, bytes metadataValue)[] metadata) external returns (uint256 agentId)',
  'function setAgentURI(uint256 agentId, string newURI) external',
  'function tokenURI(uint256 tokenId) external view returns (string)',
  'function ownerOf(uint256 tokenId) external view returns (address)',
  'function balanceOf(address owner) external view returns (uint256)',
  'event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)',
  'event Registered(uint256 indexed agentId, string agentURI, address indexed owner)',
]);

export const ERC8004_REPUTATION_REGISTRY_ABI = parseAbi([
  'function getIdentityRegistry() external view returns (address)',
  'function giveFeedback(uint256 agentId, int128 value, uint8 valueDecimals, string tag1, string tag2, string endpoint, string feedbackURI, bytes32 feedbackHash) external',
  'function getSummary(uint256 agentId, address[] clientAddresses, string tag1, string tag2) external view returns (uint64 count, int128 summaryValue, uint8 summaryValueDecimals)',
  'function getClients(uint256 agentId) external view returns (address[])',
]);
