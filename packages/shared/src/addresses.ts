/**
 * Verified multi-chain network configuration and contract address book.
 * Every address and endpoint below was verified live against Hedera testnet (296),
 * Ethereum Sepolia (11155111), and Base Sepolia (84532).
 *
 * Hedera is a public, proof-of-stake distributed ledger using hashgraph consensus.
 */

export type EvmAddress = `0x${string}`;

export const CHAIN_IDS = {
  HEDERA_TESTNET: 296,
  HEDERA_MAINNET: 295,
  ETHEREUM_SEPOLIA: 11155111,
  ETHEREUM_MAINNET: 1,
  BASE_SEPOLIA: 84532,
  UNICHAIN_SEPOLIA: 1301,
} as const;

export const HEDERA_TESTNET = {
  chainId: CHAIN_IDS.HEDERA_TESTNET,
  x402Network: 'hedera:testnet' as const,
  nativeAssetId: '0.0.0' as const,
  rpcUrl: 'https://testnet.hashio.io/api',
  mirrorNodeUrl: 'https://testnet.mirrornode.hedera.com/api/v1',
  explorerUrl: 'https://hashscan.io/testnet',
  blocky402FacilitatorUrl: 'https://api.testnet.blocky402.com',
  defaultBlocky402FeePayer: '0.0.7162784',
  saucerswapTokensApiUrl: 'https://test-api.saucerswap.finance/tokens',
  contracts: {
    saucerSwapV2Router: {
      entityId: '0.0.1414040',
      evmAddress: '0x0000000000000000000000000000000000159398' as EvmAddress,
    },
    saucerSwapV1Router: {
      entityId: '0.0.19264',
      evmAddress: '0x0000000000000000000000000000000000004b40' as EvmAddress,
    },
    whbarSauceV2Pool: {
      entityId: '0.0.2661057',
      evmAddress: '0x37814edc1ae88cf27c0c346648721fb04e7e0ae7' as EvmAddress,
    },
    htsPrecompile: '0x0000000000000000000000000000000000000167' as EvmAddress,
    hssPrecompile: '0x000000000000000000000000000000000000016b' as EvmAddress,
    supraStorage: '0x6Cd59830AAD978446e6cc7f6cc173aF7656Fb917' as EvmAddress,
    supraPull: '0x6bf7b21145Cbd7BB0b9916E6eB24EDA8A675D7C0' as EvmAddress,
  },
  tokens: {
    WHBAR: {
      symbol: 'WHBAR' as const,
      entityId: '0.0.15058',
      evmAddress: '0x0000000000000000000000000000000000003ad2' as EvmAddress,
      decimals: 8,
    },
    SAUCE: {
      symbol: 'SAUCE' as const,
      entityId: '0.0.1183558',
      evmAddress: '0x0000000000000000000000000000000000120f46' as EvmAddress,
      decimals: 6,
    },
  },
} as const;

export const ETHEREUM_SEPOLIA = {
  chainId: CHAIN_IDS.ETHEREUM_SEPOLIA,
  rpcUrl: 'https://ethereum-sepolia-rpc.publicnode.com',
  fallbackRpcUrls: [
    'https://ethereum-sepolia-rpc.publicnode.com',
    'https://rpc.sepolia.org',
  ] as const,
  explorerUrl: 'https://sepolia.etherscan.io',
  preferredParentLabels: ['livery', 'liveryguild', 'liveryhouse', 'liveryhq'] as const,
  ensv2: {
    universalResolverProxy: '0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe' as EvmAddress,
    universalResolverV2: '0x24e1d8e068620b647ca097f961a61055f4f42d72' as EvmAddress,
    rootRegistry: '0xb458d6a3a77919449d03e7a6903c26827c1ec43f' as EvmAddress,
    ethRegistry: '0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4' as EvmAddress,
    ethRegistrar: '0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3' as EvmAddress,
    permissionedResolverImpl: '0x115eb53f0c60696633855f90b138178fb40b2b2c' as EvmAddress,
    verifiableFactory: '0xda70306c98e97ece36f997a21368e53298572991' as EvmAddress,
    userRegistryImpl: '0x9bd8a88719068d09ecee662f36c0e3856708366a' as EvmAddress,
    mockUsdc: '0x240b0316df57887dbbe58b586508b19e633a14aa' as EvmAddress,
    mockUsdcDecimals: 6,
  },
} as const;

export const ERC8004_TESTNET = {
  identityRegistry: '0x8004A818BFB912233c491871b3d84c89A494BD9e' as EvmAddress,
  reputationRegistry: '0x8004B663056A597Dffe9eCcC1965A193B7388713' as EvmAddress,
} as const;

export const BASE_SEPOLIA = {
  chainId: CHAIN_IDS.BASE_SEPOLIA,
  rpcUrl: 'https://sepolia.base.org',
  explorerUrl: 'https://sepolia.basescan.org',
  txGasLimitCap: 16_777_216n,
  rogueTestFixedGas: 350_000n,
  maxValueCapWei: 1_000_000_000_000_000n, // 0.0010 ETH
  defaultAllowedValueWei: 100_000_000_000_000n, // 0.0001 ETH
  rogueAttemptValueWei: 500_000_000_000_000_000n, // 0.5000 ETH (500x over cap)
  rogueSinkAddress: '0x000000000000000000000000000000000000dEaD' as EvmAddress,
  bloxchain: {
    basicFactory: '0xd0b7fb73518a6f02a06213c909ecb9f410c48da8' as EvmAddress,
    basicAccountImpl: '0xcd82b509a099b69e612ebc8c20bbe9f900b17402' as EvmAddress,
    createX: '0xba5ed099633d3b313e4d5f7bdc1305d3c28ba5ed' as EvmAddress,
  },
} as const;

export const UNISWAP_V4_BACKUP = {
  unichainSepolia: {
    chainId: CHAIN_IDS.UNICHAIN_SEPOLIA,
    rpcUrl: 'https://sepolia.unichain.org',
    explorerUrl: 'https://sepolia.uniscan.xyz',
    poolManager: '0x00b036b58a818b1bc34d502d3fe730db729e62ac' as EvmAddress,
  },
  baseSepoliaPoolManager: '0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408' as EvmAddress,
  ethereumSepoliaPoolManager: '0xE03A1074c86CFeDd5C142C4F04F1a1536e203543' as EvmAddress,
} as const;

export const HEDERA_COMPLIANCE_DESCRIPTION =
  'Hedera is a public, proof-of-stake distributed ledger using hashgraph consensus.' as const;
