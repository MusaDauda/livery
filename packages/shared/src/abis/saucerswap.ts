import { parseAbi } from 'viem';

/**
 * SaucerSwap V2 and V1 Router & Pool ABIs for Hedera testnet (Chain ID 296).
 * - V2 SwapRouter: 0.0.1414040 (0x0000000000000000000000000000000000159398)
 * - V1 Router:     0.0.19264   (0x0000000000000000000000000000000000004b40)
 * - WHBAR/SAUCE V2 Pool (fee 3000): 0.0.2661057 (0x37814edc1ae88cf27c0c346648721fb04e7e0ae7)
 */

export const SAUCERSWAP_V2_DEFAULT_FEE = 3000;

export const SAUCERSWAP_V2_POOL_ABI = parseAbi([
  'function fee() external view returns (uint24)',
  'function token0() external view returns (address)',
  'function token1() external view returns (address)',
  'function liquidity() external view returns (uint128)',
  'function slot0() external view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)',
]);

export const SAUCERSWAP_V2_SWAP_ROUTER_ABI = parseAbi([
  'function exactInput((bytes path, address recipient, uint256 deadline, uint256 amountIn, uint256 amountOutMinimum) params) external payable returns (uint256 amountOut)',
  'function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 deadline, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96) params) external payable returns (uint256 amountOut)',
  'function refundETH() external payable',
  'function multicall(bytes[] data) external payable returns (bytes[] results)',
]);

export const SAUCERSWAP_V1_ROUTER_ABI = parseAbi([
  'function getAmountsOut(uint256 amountIn, address[] path) external view returns (uint256[] amounts)',
  'function swapExactETHForTokens(uint256 amountOutMin, address[] path, address to, uint256 deadline) external payable returns (uint256[] amounts)',
]);
