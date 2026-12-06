// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title LiverySettlementVault
 * @notice Minimal allowlisted treasury settlement receiver on Base Sepolia (Chain ID 84532),
 *         invoked exclusively via a Bloxchain Protocol BasicAccount (GuardController + RuntimeRBAC).
 *         Enforces an explicit 0.001 ETH per-trade cap alongside GuardController's target and
 *         function-selector allowlist so prompt-injected agent drains revert deterministically on-chain.
 */
contract LiverySettlementVault {
    uint256 public constant MAX_TRADE_VALUE = 0.001 ether;

    uint256 public totalSettlements;
    bytes32 public lastRoundHash;
    uint256 public lastNetProfitTinybars;
    address public immutable owner;

    error ValueExceedsCap(uint256 provided, uint256 maxCap);
    error UnauthorizedOwner(address caller);

    event VerifiedTradeRecorded(
        address indexed governedAccount,
        bytes32 indexed roundHash,
        uint256 netProfitTinybars,
        uint256 ethValue,
        uint256 timestamp
    );

    constructor(address initialOwner) {
        owner = initialOwner;
    }

    /**
     * @notice Records a Skeptic-verified guild round settled on Hedera testnet (hashgraph consensus).
     * @param roundHash keccak256 digest of the round ID and HCS sequence number.
     * @param netProfitTinybars Net round operating profit measured in Hedera tinybars.
     */
    function recordVerifiedTrade(
        bytes32 roundHash,
        uint256 netProfitTinybars
    ) external payable {
        if (msg.value > MAX_TRADE_VALUE) {
            revert ValueExceedsCap(msg.value, MAX_TRADE_VALUE);
        }
        unchecked {
            totalSettlements += 1;
        }
        lastRoundHash = roundHash;
        lastNetProfitTinybars = netProfitTinybars;
        emit VerifiedTradeRecorded(
            msg.sender,
            roundHash,
            netProfitTinybars,
            msg.value,
            block.timestamp
        );
    }

    /** @notice Allows owner to recover testnet ETH from the vault when retiring a deployment. */
    function sweep(address payable recipient) external {
        if (msg.sender != owner) revert UnauthorizedOwner(msg.sender);
        (bool ok, ) = recipient.call{value: address(this).balance}("");
        require(ok, "SWEEP_FAILED");
    }

    receive() external payable {
        if (msg.value > MAX_TRADE_VALUE) {
            revert ValueExceedsCap(msg.value, MAX_TRADE_VALUE);
        }
    }
}
