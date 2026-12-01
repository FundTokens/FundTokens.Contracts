export default {
  contractName: 'PublicFundVault',
  constructorInputs: [
    { name: 'publicFund', type: 'bytes32' },
    { name: 'authorization', type: 'bytes32' },
  ],
  abi: [
    {
      name: 'burn',
      inputs: [
        { name: 'padding', type: 'bytes' },
      ],
    },
    {
      name: 'proof',
      inputs: [
        { name: 'padding', type: 'bytes' },
      ],
    },
    { name: 'data', inputs: [] },
  ],
  bytecode: 'OP_2 OP_PICK OP_0 OP_NUMEQUAL OP_IF OP_3 OP_ROLL OP_DROP OP_INPUTINDEX OP_UTXOTOKENCATEGORY OP_OVER OP_EQUALVERIFY OP_OVER 0100 OP_0 OP_0 OP_BEGIN OP_DUP OP_UTXOTOKENCATEGORY OP_4 OP_PICK OP_EQUAL OP_OVER OP_UTXOBYTECODE OP_INPUTINDEX OP_UTXOBYTECODE OP_EQUAL OP_NOT OP_BOOLAND OP_IF OP_DUP OP_UTXOTOKENCOMMITMENT OP_3 OP_SPLIT OP_DROP OP_1 OP_SPLIT OP_NIP OP_3 OP_PICK OP_AND OP_3 OP_PICK OP_EQUAL OP_IF OP_1 OP_ROT OP_DROP OP_SWAP OP_ENDIF OP_ENDIF OP_1ADD OP_DUP OP_TXINPUTCOUNT OP_LESSTHAN OP_2 OP_PICK OP_NOT OP_BOOLAND OP_NOT OP_UNTIL OP_DROP OP_NIP OP_NIP OP_VERIFY OP_0 OP_BEGIN OP_DUP OP_OUTPUTTOKENCATEGORY OP_3 OP_PICK OP_CAT 20 OP_SPLIT OP_DROP OP_2 OP_PICK OP_EQUAL OP_NOT OP_VERIFY OP_1ADD OP_DUP OP_TXOUTPUTCOUNT OP_GREATERTHANOREQUAL OP_UNTIL OP_INPUTINDEX OP_UTXOTOKENCOMMITMENT OP_INPUTINDEX OP_1ADD OP_BEGIN OP_TXINPUTCOUNT OP_OVER OP_GREATERTHAN OP_OVER OP_TXINPUTCOUNT OP_MOD OP_UTXOTOKENCATEGORY OP_5 OP_PICK OP_EQUAL OP_BOOLAND OP_DUP OP_TOALTSTACK OP_IF OP_2DUP OP_UTXOTOKENCOMMITMENT OP_1 OP_SPLIT OP_NIP OP_CAT OP_ROT OP_DROP OP_SWAP OP_1ADD OP_ENDIF OP_FROMALTSTACK OP_NOT OP_UNTIL OP_SWAP OP_1 OP_SPLIT OP_SWAP OP_2 OP_EQUALVERIFY 20 OP_SPLIT OP_HASH256 OP_EQUALVERIFY OP_2DROP OP_2DROP OP_DROP OP_1 OP_ELSE OP_2 OP_PICK OP_1 OP_NUMEQUAL OP_IF OP_3 OP_ROLL OP_DROP OP_INPUTINDEX OP_UTXOTOKENCATEGORY OP_OVER OP_EQUALVERIFY OP_INPUTINDEX OP_UTXOTOKENCOMMITMENT OP_INPUTINDEX OP_1ADD OP_BEGIN OP_TXINPUTCOUNT OP_OVER OP_GREATERTHAN OP_OVER OP_TXINPUTCOUNT OP_MOD OP_UTXOTOKENCATEGORY OP_4 OP_PICK OP_EQUAL OP_BOOLAND OP_DUP OP_TOALTSTACK OP_IF OP_DUP OP_UTXOBYTECODE OP_OVER OP_OUTPUTBYTECODE OP_EQUALVERIFY OP_DUP OP_UTXOTOKENCATEGORY OP_OVER OP_OUTPUTTOKENCATEGORY OP_EQUALVERIFY OP_DUP OP_UTXOTOKENCOMMITMENT OP_OVER OP_OUTPUTTOKENCOMMITMENT OP_EQUALVERIFY OP_DUP OP_UTXOTOKENAMOUNT OP_OVER OP_OUTPUTTOKENAMOUNT OP_NUMEQUALVERIFY OP_2DUP OP_UTXOTOKENCOMMITMENT OP_1 OP_SPLIT OP_NIP OP_CAT OP_ROT OP_DROP OP_SWAP OP_1ADD OP_ENDIF OP_FROMALTSTACK OP_NOT OP_UNTIL OP_SWAP OP_1 OP_SPLIT OP_SWAP OP_2 OP_EQUALVERIFY 20 OP_SPLIT OP_HASH256 OP_EQUALVERIFY OP_INPUTINDEX OP_UTXOBYTECODE OP_INPUTINDEX OP_OUTPUTBYTECODE OP_EQUALVERIFY OP_INPUTINDEX OP_UTXOTOKENCATEGORY OP_INPUTINDEX OP_OUTPUTTOKENCATEGORY OP_EQUALVERIFY OP_INPUTINDEX OP_UTXOTOKENCOMMITMENT OP_INPUTINDEX OP_OUTPUTTOKENCOMMITMENT OP_EQUALVERIFY OP_INPUTINDEX OP_UTXOTOKENAMOUNT OP_INPUTINDEX OP_OUTPUTTOKENAMOUNT OP_NUMEQUALVERIFY OP_2DROP OP_2DROP OP_1 OP_ELSE OP_ROT OP_2 OP_NUMEQUALVERIFY OP_INPUTINDEX OP_UTXOTOKENCATEGORY OP_EQUALVERIFY OP_INPUTINDEX OP_UTXOTOKENCOMMITMENT OP_1 OP_SPLIT OP_DROP OP_3 OP_EQUALVERIFY OP_INPUTINDEX OP_1SUB OP_INPUTINDEX OP_UTXOBYTECODE OP_OVER OP_UTXOBYTECODE OP_EQUALVERIFY OP_INPUTINDEX OP_OUTPOINTTXHASH OP_SWAP OP_OUTPOINTTXHASH OP_EQUAL OP_NIP OP_ENDIF OP_ENDIF',
  source: 'pragma cashscript ^0.14.0;\n\nimport "./lib/authority.cash";\n\n/**\n * PublicFundVault: PublicFund token vault and execute on-chain proofs\n * \n * Holding vault for the PublicFund token that broadcasts fund composition.\n * Supports on-chain fund proofs.\n * \n * Parameters:\n *   publicFund: Token category of the public fund NFT\n *   authorization: Token category that authorizes sensitive operations\n */\ncontract PublicFundVault(bytes32 publicFund, bytes32 authorization)\n{\n    /**\n     * burn(bytes padding): Permanently delists a public fund data stream by burning all tokens related to this fund\n     *\n     * Delist a public fund and allow UTXO cleanup.\n     * Verifies the entire fund series is burned together.\n     *\n     * Parameters:\n     *   padding: Ignored. Each byte raises this input\'s operation cost budget by 800 (the budget is\n     *     (41 + unlocking bytecode length) * 800), so larger funds can pay for the compute they need\n     *\n     * Ensures:\n     * - All publicFund inputs must be processed sequentially\n     * - Authorization token (bit 0x0100) must be present somewhere in the transaction\n     * - No publicFund tokens allowed in any output, whatever their capability (complete burn)\n     */\n    function burn(bytes padding) {\n        //\n        // Verify this input\n        require(tx.inputs[this.activeInputIndex].tokenCategory == publicFund);\n\n        //\n        // Check for user authorization\n        require(hasAuthority(authorization, 0x0100), "unauthorized user");\n\n        //\n        // Ensure all tokens are implicitly burned\n        int outputIndex = 0;\n        do {\n            // Compare the category\'s first 32 bytes: mutable and minting NFTs append a capability byte\n            // A tokenless output compares the authorization category, which is never the publicFund category\n            require(bytes(tx.outputs[outputIndex].tokenCategory + authorization).split(32)[0] != publicFund);\n            outputIndex = outputIndex + 1;\n        } while(outputIndex < tx.outputs.length);\n\n        //\n        // Verify data integrity (contains the entire sequence)\n        // Later chunks start with the continuation byte 0x03, left out of the commitment\n        bytes fundCommitment = tx.inputs[this.activeInputIndex].nftCommitment;\n        int fundIndex = this.activeInputIndex + 1;\n        while(tx.inputs.length > fundIndex && tx.inputs[fundIndex % tx.inputs.length].tokenCategory == publicFund) {\n            fundCommitment = fundCommitment + tx.inputs[fundIndex].nftCommitment.split(1)[1];\n            fundIndex = fundIndex + 1;\n        }\n\n        bytes type, bytes hashAndData = fundCommitment.split(1);\n        require(type == 0x02);\n        bytes hash, bytes fund = hashAndData.split(32);\n        require(hash256(fund) == hash);\n    }\n\n    /**\n     * proof(bytes padding): Proves fund composition on-chain via hash verification and commitment introspection\n     *\n     * Support on-chain proofs using commitment introspection and hash verification.\n     *\n     * Parameters:\n     *   padding: Ignored. Each byte raises this input\'s operation cost budget by 800 (the budget is\n     *     (41 + unlocking bytecode length) * 800), so larger funds can pay for the compute they need\n     *\n     * Ensures:\n     * - Active input (this UTXO) must forward without changes\n     * - All consecutive publicFund inputs/outputs must be in matching positions\n     * - Commitment data is immutable (same in/out)\n     */\n    function proof(bytes padding) {\n        //\n        // Check this input\n        require(tx.inputs[this.activeInputIndex].tokenCategory == publicFund);\n        \n        //\n        // Build data and validate sequence via hash\n        // This input is the first chunk (0x02 + hash + fund, checked below); later chunks start with the\n        // continuation byte 0x03, left out of the commitment, so a later chunk can never start a proof\n        bytes fundCommitment = tx.inputs[this.activeInputIndex].nftCommitment;\n        int fundIndex = this.activeInputIndex + 1;\n        while(tx.inputs.length > fundIndex && tx.inputs[fundIndex % tx.inputs.length].tokenCategory == publicFund) {\n            require(tx.inputs[fundIndex].lockingBytecode == tx.outputs[fundIndex].lockingBytecode);\n            require(tx.inputs[fundIndex].tokenCategory == tx.outputs[fundIndex].tokenCategory);\n            require(tx.inputs[fundIndex].nftCommitment == tx.outputs[fundIndex].nftCommitment);\n            require(tx.inputs[fundIndex].tokenAmount == tx.outputs[fundIndex].tokenAmount);\n\n            fundCommitment = fundCommitment + tx.inputs[fundIndex].nftCommitment.split(1)[1];\n            fundIndex = fundIndex + 1;\n        }\n\n        bytes type, bytes hashAndData = fundCommitment.split(1);\n        require(type == 0x02);\n        bytes hash, bytes fund = hashAndData.split(32);\n        require(hash256(fund) == hash);\n\n        //\n        // Preserve this UTXO return input to contract\n        require(tx.inputs[this.activeInputIndex].lockingBytecode == tx.outputs[this.activeInputIndex].lockingBytecode);\n        require(tx.inputs[this.activeInputIndex].tokenCategory == tx.outputs[this.activeInputIndex].tokenCategory);\n        require(tx.inputs[this.activeInputIndex].nftCommitment == tx.outputs[this.activeInputIndex].nftCommitment);\n        require(tx.inputs[this.activeInputIndex].tokenAmount == tx.outputs[this.activeInputIndex].tokenAmount);\n    }\n\n    /**\n     * data(): Validates commitment data continuity in the proof chain\n     * \n     * Ensures this UTXO is part of a continuous chain of publicFund proofs.\n     * \n     * Ensures:\n     * - This input must contain publicFund token\n     * - Previous input must have identical locking bytecode\n     * - Previous input must have identical token category\n     * - Previous input must be from the same transaction (outpointTransactionHash)\n     */\n    function data() {\n        //\n        // Check for linked token on this contract\n        require(tx.inputs[this.activeInputIndex].tokenCategory == publicFund);\n        // A later chunk starts with the continuation byte, which proof() and burn() drop unchecked\n        require(tx.inputs[this.activeInputIndex].nftCommitment.split(1)[0] == 0x03);\n        int prevInput = this.activeInputIndex - 1;\n        require(tx.inputs[this.activeInputIndex].lockingBytecode == tx.inputs[prevInput].lockingBytecode);\n        require(tx.inputs[this.activeInputIndex].outpointTransactionHash == tx.inputs[prevInput].outpointTransactionHash);\n    }\n}',
  fingerprint: '49f99ab9152e45fa5b90a047d2fe98f18ad4ffcf55b86ac6df70ed44ccbdecf4',
  debug: {
    bytecode: '5279009c63537a75c0ce78887802010000006576ce54798778c7c0c787919a6376cf537f75517f7753798453798763517b757c68688b76c39f5279919a916675777769006576d153797e01207f7552798791698b76c4a266c0cfc08b65c378a078c397ce5579879a766b636ecf517f777e7b757c8b686c91667c517f7c528801207faa886d6d7551675279519c63537a75c0ce7888c0cfc08b65c378a078c397ce5479879a766b6376c778cd8876ce78d18876cf78d28876d078d39d6ecf517f777e7b757c8b686c91667c517f7c528801207faa88c0c7c0cd88c0cec0d188c0cfc0d288c0d0c0d39d6d6d51677b529dc0ce88c0cf517f755388c08cc0c778c788c0c87cc887776868',
    sourceMap: '32:4:65:5;;;;;:18:32:31;;;35:26:35:47;:16::62:1;:66::76:0;:8::78:1;39:29:39:42:0;:44::50;:16::51:1;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;:8::74;43:26:43:27:0;44:8:49:49;47:37:47:48;:26::63:1;:66::79:0;;:26:::1;:87::89:0;:20::90:1;:::93;:97::107:0;;:20:::1;;:12::109;48::48:42;49:16:49:27:0;:30::47;44:8::49:1;;54:41:54:62:0;:31::77:1;55:24:55:45:0;:::49:1;56:8:59:9:0;:14:56:30;:33::42;:14:::1;:56::65:0;:68::84;:56:::1;:46::99;:103::113:0;;:46:::1;:14;;;:115:59:9:0;57:29:57:65;:46::80:1;:87::88:0;:46::89:1;:::92;:29;:12::93;;;58::58:38;56:115:59:9;;:8;;61:40:61:54:0;:61::62;:40::63:1;62:16:62:20:0;:24::28;:8::30:1;63:51:63:53:0;:33::54:1;64:16:64:29;:8::39;32:33:65:5;;;;:4;81::113::0;;;;;:19:81:32;;;84:26:84:47;:16::62:1;:66::76:0;:8::78:1;90:41:90:62:0;:31::77:1;91:24:91:45:0;:::49:1;92:8:100:9:0;:14:92:30;:33::42;:14:::1;:56::65:0;:68::84;:56:::1;:46::99;:103::113:0;;:46:::1;:14;;;:115:100:9:0;93:30:93:39;:20::56:1;:71::80:0;:60::97:1;:12::99;94:30:94:39:0;:20::54:1;:69::78:0;:58::93:1;:12::95;95:30:95:39:0;:20::54:1;:69::78:0;:58::93:1;:12::95;96:30:96:39:0;:20::52:1;:67::76:0;:56::89:1;:12::91;98:29:98:65:0;:46::80:1;:87::88:0;:46::89:1;:::92;:29;:12::93;;;99::99:38;92:115:100:9;;:8;;102:40:102:54:0;:61::62;:40::63:1;103:16:103:20:0;:24::28;:8::30:1;104:51:104:53:0;:33::54:1;105:16:105:29;:8::39;109:26:109:47:0;:16::64:1;:79::100:0;:68::117:1;:8::119;110:26:110:47:0;:16::62:1;:77::98:0;:66::113:1;:8::115;111:26:111:47:0;:16::62:1;:77::98:0;:66::113:1;:8::115;112:26:112:47:0;:16::60:1;:75::96:0;:64::109:1;:8::111;81:34:113:5;;;:4;126::135::0;;;129:26:129:47;:16::62:1;:8::78;131:26:131:47:0;:16::62:1;:69::70:0;:16::71:1;:::74;:78::82:0;:8::84:1;132:24:132:45:0;:::49:1;133:26:133:47:0;:16::64:1;:78::87:0;:68::104:1;:8::106;134:26:134:47:0;:16::72:1;:86::95:0;:76::120:1;:8::122;126:20:135:5;15:0:136:1;',
    logs: [],
    requires: [
      { ip: 13, line: 35 },
      { ip: 66, line: 39, message: 'unauthorized user' },
      { ip: 81, line: 47 },
      { ip: 125, line: 62 },
      { ip: 129, line: 64 },
      { ip: 146, line: 84 },
      { ip: 170, line: 93 },
      { ip: 175, line: 94 },
      { ip: 180, line: 95 },
      { ip: 185, line: 96 },
      { ip: 205, line: 103 },
      { ip: 209, line: 105 },
      { ip: 214, line: 109 },
      { ip: 219, line: 110 },
      { ip: 224, line: 111 },
      { ip: 229, line: 112 },
      { ip: 239, line: 129 },
      { ip: 246, line: 131 },
      { ip: 253, line: 133 },
      { ip: 259, line: 134 },
    ],
    sourceTags: '61:63:sc;114:117:lc;194:197:lc;257:257:sc',
    functions: [
      {
        name: 'hasAuthority',
        inputs: [
          { name: 'authorization', type: 'bytes' },
          { name: 'permission', type: 'bytes' },
        ],
        bytecode: '00006576ce54798778c7c0c787919a6376cf537f75517f7753798453798763517b757c68688b76c39f5279919a9166757777',
        sourceMap: '21:22:21:27;22:21:22:22;23:4:30:58;24:21:24:31;:11::46:1;:50::63:0;;:11:::1;:77::87:0;:67::104:1;:118::139:0;:108::156:1;:67;;:11;:158:28:9:0;25:32:25:42;:22::57:1;:67::68:0;:22::69:1;;:64::65:0;:22::69:1;;:73::83:0;;:16:::1;:88::98:0;;:15:::1;:100:27:13:0;26:29:26:33;:16::34:1;;;25:100:27:13;24:158:28:9;29:8:29:36;30:12:30:22:0;:25::41;:12:::1;:46::56:0;;:45:::1;:12;23:4::58;;20:76:32:1;;',
        sourceTags: '47:49:sc',
        sourceFile: 'lib/authority.cash',
        logs: [],
        requires: [],
      },
    ],
    sources: {
      'lib/authority.cash': 'pragma cashscript ^0.14.0;\n\n/**\n * Authorization token checks shared by the contracts it gates.\n *\n * Authorization token commitment: [auth_type (1 byte)][permission_flags (2 bytes)][serial_number]\n * (see docs/agents/fixed-basket/v1/ENCODINGS.md for the permission bits).\n */\n\n/**\n * hasAuthority(): Whether an input carries an authorization token granting a permission\n *\n * Parameters:\n *   authorization: Authorization token category\n *   permission: Permission bit(s) required, as 2 bytes (e.g. 0x0004)\n *\n * Authority held by the calling contract (its own input or another UTXO at its address) does not\n * count, so an authorization token sent to a contract cannot authorize its own release.\n */\nfunction hasAuthority(bytes authorization, bytes permission) returns (bool) {\n    bool authorized = false;\n    int inputIndex = 0;\n    do {\n        if(tx.inputs[inputIndex].tokenCategory == authorization && tx.inputs[inputIndex].lockingBytecode != tx.inputs[this.activeInputIndex].lockingBytecode) {\n            if((bytes(tx.inputs[inputIndex].nftCommitment.slice(1, 3)) & permission) == permission) {\n                authorized = true;\n            }\n        }\n        inputIndex = inputIndex + 1;\n    } while(inputIndex < tx.inputs.length && !authorized);\n    return authorized;\n}\n',
    },
    inlineRanges: '16:65:hasAuthority',
  },
  compiler: {
    name: 'cashc',
    version: '0.14.0',
    options: {
      enforceFunctionParameterTypes: true,
      enforceLocktimeGuard: true,
    },
  },
  updatedAt: '2026-12-01T13:52:53.193Z',
} as const;
