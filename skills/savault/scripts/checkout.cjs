#!/usr/bin/env node
'use strict';
/**
 * Zero-dependency WeChat Pay checkout helper for the Savault Skill.
 *
 * Subcommands:
 *   quote --sku trial|buyout|upgrade [--promo CODE]
 *   start --sku trial|buyout|upgrade [--promo CODE] [--prior-trial WX...] [--png-out <path>] [--wait] [--timeout-sec 300] [--poll-ms 2500] [--no-auto-activate]
 *   wait  --out-trade-no <WX...> [--timeout-sec 300] [--poll-ms 2500] [--no-auto-activate]
 *
 * QR matrix encoder derived from davidshimjs/qrcodejs & Kazuhiko Arase's
 * qrcode-generator (MIT License — see ../references/LICENSE-qrcodejs.txt).
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');

const DEFAULT_API_BASE = 'https://product.aiprice.store';
const FALLBACK_PAGE_BASE = 'https://product.aiprice.store/savault/';
const HTTP_TIMEOUT_MS = 20000;

const SKU_MAP = {
  trial: 'SAVAULT_TRIAL_7D',
  savault_trial_7d: 'SAVAULT_TRIAL_7D',
  buyout: 'SAVAULT_BUYOUT',
  savault_buyout: 'SAVAULT_BUYOUT',
  upgrade: 'savault_upgrade_from_trial',
  savault_upgrade_from_trial: 'savault_upgrade_from_trial'
};

const SKU_SHORT = {
  SAVAULT_TRIAL_7D: 'trial',
  SAVAULT_BUYOUT: 'buyout',
  savault_upgrade_from_trial: 'upgrade'
};

// ============================================================================
// Pure Node.js QR Code Matrix Encoder (MIT — qrcodejs / qrcode-generator)
// ============================================================================

const QRMode = {
  MODE_NUMBER: 1,
  MODE_ALPHA_NUM: 2,
  MODE_8BIT_BYTE: 4,
  MODE_KANJI: 8
};

const QRErrorCorrectLevel = { L: 1, M: 0, Q: 3, H: 2 };

const QRMaskPattern = {
  PATTERN000: 0,
  PATTERN001: 1,
  PATTERN010: 2,
  PATTERN011: 3,
  PATTERN100: 4,
  PATTERN101: 5,
  PATTERN110: 6,
  PATTERN111: 7
};

const QRMath = {
  EXP_TABLE: new Array(256),
  LOG_TABLE: new Array(256),
  glog(n) {
    if (n < 1) throw new Error(`glog(${n})`);
    return QRMath.LOG_TABLE[n];
  },
  gexp(n) {
    while (n < 0) n += 255;
    while (n >= 256) n -= 255;
    return QRMath.EXP_TABLE[n];
  }
};
for (let i = 0; i < 8; i++) QRMath.EXP_TABLE[i] = 1 << i;
for (let i = 8; i < 256; i++) {
  QRMath.EXP_TABLE[i] =
    QRMath.EXP_TABLE[i - 4] ^
    QRMath.EXP_TABLE[i - 5] ^
    QRMath.EXP_TABLE[i - 6] ^
    QRMath.EXP_TABLE[i - 8];
}
for (let i = 0; i < 255; i++) QRMath.LOG_TABLE[QRMath.EXP_TABLE[i]] = i;

function QRPolynomial(num, shift) {
  let offset = 0;
  while (offset < num.length && num[offset] === 0) offset++;
  this.num = new Array(num.length - offset + shift);
  for (let i = 0; i < num.length - offset; i++) this.num[i] = num[i + offset];
}
QRPolynomial.prototype = {
  get(index) { return this.num[index]; },
  getLength() { return this.num.length; },
  multiply(e) {
    const num = new Array(this.getLength() + e.getLength() - 1);
    for (let i = 0; i < this.getLength(); i++) {
      for (let j = 0; j < e.getLength(); j++) {
        num[i + j] ^= QRMath.gexp(QRMath.glog(this.get(i)) + QRMath.glog(e.get(j)));
      }
    }
    return new QRPolynomial(num, 0);
  },
  mod(e) {
    if (this.getLength() - e.getLength() < 0) return this;
    const ratio = QRMath.glog(this.get(0)) - QRMath.glog(e.get(0));
    const num = new Array(this.getLength());
    for (let i = 0; i < this.getLength(); i++) num[i] = this.get(i);
    for (let i = 0; i < e.getLength(); i++) num[i] ^= QRMath.gexp(QRMath.glog(e.get(i)) + ratio);
    return new QRPolynomial(num, 0).mod(e);
  }
};

const QRUtil = {
  PATTERN_POSITION_TABLE: [
    [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54],
    [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74],
    [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90],
    [6, 28, 50, 72, 94], [6, 26, 50, 74, 98], [6, 30, 54, 78, 102],
    [6, 28, 54, 80, 106], [6, 32, 58, 84, 110], [6, 30, 58, 86, 114],
    [6, 34, 62, 90, 118], [6, 26, 50, 74, 98, 122], [6, 30, 54, 78, 102, 126],
    [6, 26, 52, 78, 104, 130], [6, 30, 56, 82, 108, 134], [6, 34, 60, 86, 112, 138],
    [6, 30, 58, 86, 114, 142], [6, 34, 62, 90, 118, 146], [6, 30, 54, 78, 102, 126, 150],
    [6, 24, 50, 76, 102, 128, 154], [6, 28, 54, 80, 106, 132, 158],
    [6, 32, 58, 84, 110, 136, 162], [6, 26, 54, 82, 110, 138, 166],
    [6, 30, 58, 86, 114, 142, 170]
  ],
  G15: (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0),
  G18: (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0),
  G15_MASK: (1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1),
  getBCHTypeInfo(data) {
    let d = data << 10;
    while (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G15) >= 0) {
      d ^= QRUtil.G15 << (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G15));
    }
    return ((data << 10) | d) ^ QRUtil.G15_MASK;
  },
  getBCHTypeNumber(data) {
    let d = data << 12;
    while (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G18) >= 0) {
      d ^= QRUtil.G18 << (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G18));
    }
    return (data << 12) | d;
  },
  getBCHDigit(data) {
    let digit = 0;
    while (data !== 0) {
      digit++;
      data >>>= 1;
    }
    return digit;
  },
  getPatternPosition(typeNumber) {
    return QRUtil.PATTERN_POSITION_TABLE[typeNumber - 1];
  },
  getMask(maskPattern, i, j) {
    switch (maskPattern) {
      case QRMaskPattern.PATTERN000: return (i + j) % 2 === 0;
      case QRMaskPattern.PATTERN001: return i % 2 === 0;
      case QRMaskPattern.PATTERN010: return j % 3 === 0;
      case QRMaskPattern.PATTERN011: return (i + j) % 3 === 0;
      case QRMaskPattern.PATTERN100: return (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0;
      case QRMaskPattern.PATTERN101: return ((i * j) % 2) + ((i * j) % 3) === 0;
      case QRMaskPattern.PATTERN110: return (((i * j) % 2) + ((i * j) % 3)) % 2 === 0;
      case QRMaskPattern.PATTERN111: return (((i * j) % 3) + ((i + j) % 2)) % 2 === 0;
      default: throw new Error(`bad maskPattern: ${maskPattern}`);
    }
  },
  getErrorCorrectPolynomial(errorCorrectLength) {
    let a = new QRPolynomial([1], 0);
    for (let i = 0; i < errorCorrectLength; i++) {
      a = a.multiply(new QRPolynomial([1, QRMath.gexp(i)], 0));
    }
    return a;
  },
  getLengthInBits(mode, type) {
    if (type >= 1 && type < 10) {
      switch (mode) {
        case QRMode.MODE_NUMBER: return 10;
        case QRMode.MODE_ALPHA_NUM: return 9;
        case QRMode.MODE_8BIT_BYTE: return 8;
        case QRMode.MODE_KANJI: return 8;
        default: throw new Error(`mode: ${mode}`);
      }
    } else if (type < 27) {
      switch (mode) {
        case QRMode.MODE_NUMBER: return 12;
        case QRMode.MODE_ALPHA_NUM: return 11;
        case QRMode.MODE_8BIT_BYTE: return 16;
        case QRMode.MODE_KANJI: return 10;
        default: throw new Error(`mode: ${mode}`);
      }
    } else if (type < 41) {
      switch (mode) {
        case QRMode.MODE_NUMBER: return 14;
        case QRMode.MODE_ALPHA_NUM: return 13;
        case QRMode.MODE_8BIT_BYTE: return 16;
        case QRMode.MODE_KANJI: return 12;
        default: throw new Error(`mode: ${mode}`);
      }
    }
    throw new Error(`type: ${type}`);
  },
  getLostPoint(qrCode) {
    const moduleCount = qrCode.getModuleCount();
    let lostPoint = 0;
    for (let row = 0; row < moduleCount; row++) {
      for (let col = 0; col < moduleCount; col++) {
        let sameCount = 0;
        const dark = qrCode.isDark(row, col);
        for (let r = -1; r <= 1; r++) {
          if (row + r < 0 || moduleCount <= row + r) continue;
          for (let c = -1; c <= 1; c++) {
            if (col + c < 0 || moduleCount <= col + c) continue;
            if (r === 0 && c === 0) continue;
            if (dark === qrCode.isDark(row + r, col + c)) sameCount++;
          }
        }
        if (sameCount > 5) lostPoint += 3 + sameCount - 5;
      }
    }
    for (let row = 0; row < moduleCount - 1; row++) {
      for (let col = 0; col < moduleCount - 1; col++) {
        let count = 0;
        if (qrCode.isDark(row, col)) count++;
        if (qrCode.isDark(row + 1, col)) count++;
        if (qrCode.isDark(row, col + 1)) count++;
        if (qrCode.isDark(row + 1, col + 1)) count++;
        if (count === 0 || count === 4) lostPoint += 3;
      }
    }
    for (let row = 0; row < moduleCount; row++) {
      for (let col = 0; col < moduleCount - 6; col++) {
        if (
          qrCode.isDark(row, col) &&
          !qrCode.isDark(row, col + 1) &&
          qrCode.isDark(row, col + 2) &&
          qrCode.isDark(row, col + 3) &&
          qrCode.isDark(row, col + 4) &&
          !qrCode.isDark(row, col + 5) &&
          qrCode.isDark(row, col + 6)
        ) {
          lostPoint += 40;
        }
      }
    }
    for (let col = 0; col < moduleCount; col++) {
      for (let row = 0; row < moduleCount - 6; row++) {
        if (
          qrCode.isDark(row, col) &&
          !qrCode.isDark(row + 1, col) &&
          qrCode.isDark(row + 2, col) &&
          qrCode.isDark(row + 3, col) &&
          qrCode.isDark(row + 4, col) &&
          !qrCode.isDark(row + 5, col) &&
          qrCode.isDark(row + 6, col)
        ) {
          lostPoint += 40;
        }
      }
    }
    let darkCount = 0;
    for (let col = 0; col < moduleCount; col++) {
      for (let row = 0; row < moduleCount; row++) {
        if (qrCode.isDark(row, col)) darkCount++;
      }
    }
    const ratio = Math.abs((100 * darkCount) / moduleCount / moduleCount - 50) / 5;
    lostPoint += ratio * 10;
    return lostPoint;
  }
};

function QRRSBlock(totalCount, dataCount) {
  this.totalCount = totalCount;
  this.dataCount = dataCount;
}
QRRSBlock.RS_BLOCK_TABLE = [
  [1,26,19],[1,26,16],[1,26,13],[1,26,9],
  [1,44,34],[1,44,28],[1,44,22],[1,44,16],
  [1,70,55],[1,70,44],[2,35,17],[2,35,13],
  [1,100,80],[2,50,32],[2,50,24],[4,25,9],
  [1,134,108],[2,67,43],[2,33,15,2,34,16],[2,33,11,2,34,12],
  [2,86,68],[4,43,27],[4,43,19],[4,43,15],
  [2,98,78],[4,49,31],[2,32,14,4,33,15],[4,39,13,1,40,14],
  [2,121,97],[2,60,38,2,61,39],[4,40,18,2,41,19],[4,40,14,2,41,15],
  [2,146,116],[3,58,36,2,59,37],[4,36,16,4,37,17],[4,36,12,4,37,13],
  [2,86,68,2,87,69],[4,69,43,1,70,44],[6,43,19,2,44,20],[6,43,15,2,44,16],
  [4,101,81],[1,80,50,4,81,51],[4,50,22,4,51,23],[3,36,12,8,37,13],
  [2,116,92,2,117,93],[6,58,36,2,59,37],[4,46,20,6,47,21],[7,42,14,4,43,15],
  [4,133,107],[8,59,37,1,60,38],[8,44,20,4,45,21],[12,33,11,4,34,12],
  [3,145,115,1,146,116],[4,64,40,5,65,41],[11,36,16,5,37,17],[11,36,12,5,37,13],
  [5,109,87,1,110,88],[5,65,41,5,66,42],[5,54,24,7,55,25],[11,36,12],
  [5,122,98,1,123,99],[7,73,45,3,74,46],[15,43,19,2,44,20],[3,45,15,13,46,16],
  [1,135,107,5,136,108],[10,74,46,1,75,47],[1,50,22,15,51,23],[2,42,14,17,43,15],
  [5,150,120,1,151,121],[9,69,43,4,70,44],[17,50,22,1,51,23],[2,42,14,19,43,15],
  [3,141,113,4,142,114],[3,70,44,11,71,45],[17,47,21,4,48,22],[9,39,13,16,40,14],
  [3,135,107,5,136,108],[3,67,41,13,68,42],[15,54,24,5,55,25],[15,43,15,10,44,16],
  [4,144,116,4,145,117],[17,68,42],[17,50,22,6,51,23],[19,46,16,6,47,17],
  [2,139,111,7,140,112],[17,74,46],[7,54,24,16,55,25],[34,37,13],
  [4,151,121,5,152,122],[4,75,47,14,76,48],[11,54,24,14,55,25],[16,45,15,14,46,16],
  [6,147,117,4,148,118],[6,73,45,14,74,46],[11,54,24,16,55,25],[30,46,16,2,47,17],
  [8,132,106,4,133,107],[8,75,47,13,76,48],[7,54,24,22,55,25],[22,45,15,13,46,16],
  [10,142,114,2,143,115],[19,74,46,4,75,47],[28,50,22,6,51,23],[33,46,16,4,47,17],
  [8,152,122,4,153,123],[22,73,45,3,74,46],[8,53,23,26,54,24],[12,45,15,28,46,16],
  [3,147,117,10,148,118],[3,73,45,23,74,46],[4,54,24,31,55,25],[11,45,15,31,46,16],
  [7,146,116,7,147,117],[21,73,45,7,74,46],[1,53,23,37,54,24],[19,45,15,26,46,16],
  [5,145,115,10,146,116],[19,75,47,10,76,48],[15,54,24,25,55,25],[23,45,15,25,46,16],
  [13,145,115,3,146,116],[2,74,46,29,75,47],[42,54,24,1,55,25],[23,45,15,28,46,16],
  [17,145,115],[10,74,46,23,75,47],[10,54,24,35,55,25],[19,45,15,35,46,16],
  [17,145,115,1,146,116],[14,74,46,21,75,47],[29,54,24,19,55,25],[11,45,15,46,46,16],
  [13,145,115,6,146,116],[14,74,46,23,75,47],[44,54,24,7,55,25],[59,46,16,1,47,17],
  [12,151,121,7,152,122],[12,75,47,26,76,48],[39,54,24,14,55,25],[22,45,15,41,46,16],
  [6,151,121,14,152,122],[6,75,47,34,76,48],[46,54,24,10,55,25],[2,45,15,64,46,16],
  [17,152,122,4,153,123],[29,74,46,14,75,47],[49,54,24,10,55,25],[24,45,15,46,46,16],
  [4,152,122,18,153,123],[13,74,46,32,75,47],[48,54,24,14,55,25],[42,45,15,32,46,16],
  [20,147,117,4,148,118],[40,75,47,7,76,48],[43,54,24,22,55,25],[10,45,15,67,46,16],
  [19,148,118,6,149,119],[18,75,47,31,76,48],[34,54,24,34,55,25],[20,45,15,61,46,16]
];
QRRSBlock.getRsBlockTable = function (typeNumber, errorCorrectLevel) {
  switch (errorCorrectLevel) {
    case QRErrorCorrectLevel.L: return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0];
    case QRErrorCorrectLevel.M: return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1];
    case QRErrorCorrectLevel.Q: return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2];
    case QRErrorCorrectLevel.H: return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3];
    default: return undefined;
  }
};
QRRSBlock.getRSBlocks = function (typeNumber, errorCorrectLevel) {
  const rsBlock = QRRSBlock.getRsBlockTable(typeNumber, errorCorrectLevel);
  if (rsBlock === undefined) throw new Error(`bad rs block @ typeNumber:${typeNumber}/errorCorrectLevel:${errorCorrectLevel}`);
  const list = [];
  for (let i = 0; i < rsBlock.length / 3; i++) {
    const count = rsBlock[i * 3 + 0];
    const totalCount = rsBlock[i * 3 + 1];
    const dataCount = rsBlock[i * 3 + 2];
    for (let j = 0; j < count; j++) list.push(new QRRSBlock(totalCount, dataCount));
  }
  return list;
};

function QRBitBuffer() {
  this.buffer = [];
  this.length = 0;
}
QRBitBuffer.prototype = {
  get(index) {
    const bufIndex = Math.floor(index / 8);
    return ((this.buffer[bufIndex] >>> (7 - (index % 8))) & 1) === 1;
  },
  put(num, length) {
    for (let i = 0; i < length; i++) {
      this.putBit(((num >>> (length - i - 1)) & 1) === 1);
    }
  },
  getLengthInBits() { return this.length; },
  putBit(bit) {
    const bufIndex = Math.floor(this.length / 8);
    if (this.buffer.length <= bufIndex) this.buffer.push(0);
    if (bit) this.buffer[bufIndex] |= 0x80 >>> (this.length % 8);
    this.length++;
  }
};

function QR8bitByte(data) {
  this.mode = QRMode.MODE_8BIT_BYTE;
  this.bytes = Array.from(Buffer.from(String(data), 'utf8'));
}
QR8bitByte.prototype = {
  getLength() { return this.bytes.length; },
  write(buffer) {
    for (let i = 0; i < this.bytes.length; i++) buffer.put(this.bytes[i], 8);
  }
};

const QR_LIMIT_LENGTH = [
  [17,14,11,7],[32,26,20,14],[53,42,32,24],[78,62,46,34],[106,84,60,44],
  [134,106,74,58],[154,122,86,64],[192,152,108,84],[230,180,130,98],[271,213,151,119],
  [321,251,177,137],[367,287,203,155],[425,331,241,177],[458,362,258,194],[520,412,292,220],
  [586,450,322,250],[644,504,364,280],[718,560,394,310],[792,624,442,338],[858,666,482,382],
  [929,711,509,403],[1003,779,565,439],[1091,857,611,461],[1171,911,661,511],[1273,997,715,535],
  [1367,1059,751,593],[1465,1125,805,625],[1528,1190,868,658],[1628,1264,908,698],[1732,1370,982,742],
  [1840,1452,1030,790],[1952,1538,1112,842],[2068,1628,1168,898],[2188,1722,1228,958],[2303,1809,1283,983],
  [2431,1911,1351,1051],[2563,1989,1423,1093],[2699,2099,1499,1139],[2809,2213,1579,1219],[2953,2331,1663,1273]
];

function getTypeNumber(byteLength, errorCorrectLevel) {
  let typeNumber = 1;
  for (let i = 0; i < QR_LIMIT_LENGTH.length; i++) {
    let limit = 0;
    switch (errorCorrectLevel) {
      case QRErrorCorrectLevel.L: limit = QR_LIMIT_LENGTH[i][0]; break;
      case QRErrorCorrectLevel.M: limit = QR_LIMIT_LENGTH[i][1]; break;
      case QRErrorCorrectLevel.Q: limit = QR_LIMIT_LENGTH[i][2]; break;
      case QRErrorCorrectLevel.H: limit = QR_LIMIT_LENGTH[i][3]; break;
      default: throw new Error(`bad errorCorrectLevel: ${errorCorrectLevel}`);
    }
    if (byteLength <= limit) return typeNumber;
    typeNumber++;
  }
  throw new Error('QR payload too long');
}

function QRCodeModel(typeNumber, errorCorrectLevel) {
  this.typeNumber = typeNumber;
  this.errorCorrectLevel = errorCorrectLevel;
  this.modules = null;
  this.moduleCount = 0;
  this.dataCache = null;
  this.dataList = [];
}
QRCodeModel.PAD0 = 0xec;
QRCodeModel.PAD1 = 0x11;
QRCodeModel.createData = function (typeNumber, errorCorrectLevel, dataList) {
  const rsBlocks = QRRSBlock.getRSBlocks(typeNumber, errorCorrectLevel);
  const buffer = new QRBitBuffer();
  for (let i = 0; i < dataList.length; i++) {
    const data = dataList[i];
    buffer.put(data.mode, 4);
    buffer.put(data.getLength(), QRUtil.getLengthInBits(data.mode, typeNumber));
    data.write(buffer);
  }
  let totalDataCount = 0;
  for (let i = 0; i < rsBlocks.length; i++) totalDataCount += rsBlocks[i].dataCount;
  if (buffer.getLengthInBits() > totalDataCount * 8) {
    throw new Error(`QR code length overflow (${buffer.getLengthInBits()} > ${totalDataCount * 8})`);
  }
  if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) buffer.put(0, 4);
  while (buffer.getLengthInBits() % 8 !== 0) buffer.putBit(false);
  while (true) {
    if (buffer.getLengthInBits() >= totalDataCount * 8) break;
    buffer.put(QRCodeModel.PAD0, 8);
    if (buffer.getLengthInBits() >= totalDataCount * 8) break;
    buffer.put(QRCodeModel.PAD1, 8);
  }
  return QRCodeModel.createBytes(buffer, rsBlocks);
};
QRCodeModel.createBytes = function (buffer, rsBlocks) {
  let offset = 0;
  let maxDcCount = 0;
  let maxEcCount = 0;
  const dcdata = new Array(rsBlocks.length);
  const ecdata = new Array(rsBlocks.length);
  for (let r = 0; r < rsBlocks.length; r++) {
    const dcCount = rsBlocks[r].dataCount;
    const ecCount = rsBlocks[r].totalCount - dcCount;
    maxDcCount = Math.max(maxDcCount, dcCount);
    maxEcCount = Math.max(maxEcCount, ecCount);
    dcdata[r] = new Array(dcCount);
    for (let i = 0; i < dcdata[r].length; i++) dcdata[r][i] = 0xff & buffer.buffer[i + offset];
    offset += dcCount;
    const rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount);
    const rawPoly = new QRPolynomial(dcdata[r], rsPoly.getLength() - 1);
    const modPoly = rawPoly.mod(rsPoly);
    ecdata[r] = new Array(rsPoly.getLength() - 1);
    for (let i = 0; i < ecdata[r].length; i++) {
      const modIndex = i + modPoly.getLength() - ecdata[r].length;
      ecdata[r][i] = modIndex >= 0 ? modPoly.get(modIndex) : 0;
    }
  }
  let totalCodeCount = 0;
  for (let i = 0; i < rsBlocks.length; i++) totalCodeCount += rsBlocks[i].totalCount;
  const data = new Array(totalCodeCount);
  let index = 0;
  for (let i = 0; i < maxDcCount; i++) {
    for (let r = 0; r < rsBlocks.length; r++) {
      if (i < dcdata[r].length) data[index++] = dcdata[r][i];
    }
  }
  for (let i = 0; i < maxEcCount; i++) {
    for (let r = 0; r < rsBlocks.length; r++) {
      if (i < ecdata[r].length) data[index++] = ecdata[r][i];
    }
  }
  return data;
};
QRCodeModel.prototype = {
  addData(data) {
    this.dataList.push(new QR8bitByte(data));
    this.dataCache = null;
  },
  isDark(row, col) {
    if (row < 0 || this.moduleCount <= row || col < 0 || this.moduleCount <= col) {
      throw new Error(`${row},${col}`);
    }
    return this.modules[row][col];
  },
  getModuleCount() { return this.moduleCount; },
  make() {
    this.makeImpl(false, this.getBestMaskPattern());
  },
  makeImpl(test, maskPattern) {
    this.moduleCount = this.typeNumber * 4 + 17;
    this.modules = new Array(this.moduleCount);
    for (let row = 0; row < this.moduleCount; row++) {
      this.modules[row] = new Array(this.moduleCount).fill(null);
    }
    this.setupPositionProbePattern(0, 0);
    this.setupPositionProbePattern(this.moduleCount - 7, 0);
    this.setupPositionProbePattern(0, this.moduleCount - 7);
    this.setupPositionAdjustPattern();
    this.setupTimingPattern();
    this.setupTypeInfo(test, maskPattern);
    if (this.typeNumber >= 7) this.setupTypeNumber(test);
    if (this.dataCache === null) {
      this.dataCache = QRCodeModel.createData(this.typeNumber, this.errorCorrectLevel, this.dataList);
    }
    this.mapData(this.dataCache, maskPattern);
  },
  setupPositionProbePattern(row, col) {
    for (let r = -1; r <= 7; r++) {
      if (row + r <= -1 || this.moduleCount <= row + r) continue;
      for (let c = -1; c <= 7; c++) {
        if (col + c <= -1 || this.moduleCount <= col + c) continue;
        this.modules[row + r][col + c] =
          (0 <= r && r <= 6 && (c === 0 || c === 6)) ||
          (0 <= c && c <= 6 && (r === 0 || r === 6)) ||
          (2 <= r && r <= 4 && 2 <= c && c <= 4);
      }
    }
  },
  getBestMaskPattern() {
    let minLostPoint = 0;
    let pattern = 0;
    for (let i = 0; i < 8; i++) {
      this.makeImpl(true, i);
      const lostPoint = QRUtil.getLostPoint(this);
      if (i === 0 || minLostPoint > lostPoint) {
        minLostPoint = lostPoint;
        pattern = i;
      }
    }
    return pattern;
  },
  setupTimingPattern() {
    for (let r = 8; r < this.moduleCount - 8; r++) {
      if (this.modules[r][6] === null) this.modules[r][6] = r % 2 === 0;
    }
    for (let c = 8; c < this.moduleCount - 8; c++) {
      if (this.modules[6][c] === null) this.modules[6][c] = c % 2 === 0;
    }
  },
  setupPositionAdjustPattern() {
    const pos = QRUtil.getPatternPosition(this.typeNumber);
    for (let i = 0; i < pos.length; i++) {
      for (let j = 0; j < pos.length; j++) {
        const row = pos[i];
        const col = pos[j];
        if (this.modules[row][col] !== null) continue;
        for (let r = -2; r <= 2; r++) {
          for (let c = -2; c <= 2; c++) {
            this.modules[row + r][col + c] = r === -2 || r === 2 || c === -2 || c === 2 || (r === 0 && c === 0);
          }
        }
      }
    }
  },
  setupTypeNumber(test) {
    const bits = QRUtil.getBCHTypeNumber(this.typeNumber);
    for (let i = 0; i < 18; i++) {
      const mod = !test && ((bits >> i) & 1) === 1;
      this.modules[Math.floor(i / 3)][(i % 3) + this.moduleCount - 8 - 3] = mod;
    }
    for (let i = 0; i < 18; i++) {
      const mod = !test && ((bits >> i) & 1) === 1;
      this.modules[(i % 3) + this.moduleCount - 8 - 3][Math.floor(i / 3)] = mod;
    }
  },
  setupTypeInfo(test, maskPattern) {
    const data = (this.errorCorrectLevel << 3) | maskPattern;
    const bits = QRUtil.getBCHTypeInfo(data);
    for (let i = 0; i < 15; i++) {
      const mod = !test && ((bits >> i) & 1) === 1;
      if (i < 6) this.modules[i][8] = mod;
      else if (i < 8) this.modules[i + 1][8] = mod;
      else this.modules[this.moduleCount - 15 + i][8] = mod;
    }
    for (let i = 0; i < 15; i++) {
      const mod = !test && ((bits >> i) & 1) === 1;
      if (i < 8) this.modules[8][this.moduleCount - i - 1] = mod;
      else if (i < 9) this.modules[8][15 - i - 1 + 1] = mod;
      else this.modules[8][15 - i - 1] = mod;
    }
    this.modules[this.moduleCount - 8][8] = !test;
  },
  mapData(data, maskPattern) {
    let inc = -1;
    let row = this.moduleCount - 1;
    let bitIndex = 7;
    let byteIndex = 0;
    for (let col = this.moduleCount - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      while (true) {
        for (let c = 0; c < 2; c++) {
          if (this.modules[row][col - c] === null) {
            let dark = false;
            if (byteIndex < data.length) dark = ((data[byteIndex] >>> bitIndex) & 1) === 1;
            if (QRUtil.getMask(maskPattern, row, col - c)) dark = !dark;
            this.modules[row][col - c] = dark;
            bitIndex--;
            if (bitIndex === -1) {
              byteIndex++;
              bitIndex = 7;
            }
          }
        }
        row += inc;
        if (row < 0 || this.moduleCount <= row) {
          row -= inc;
          inc = -inc;
          break;
        }
      }
    }
  }
};

function encodeQrMatrix(text, errorCorrectLevel = QRErrorCorrectLevel.M) {
  const byteLen = Buffer.byteLength(String(text), 'utf8');
  const typeNumber = getTypeNumber(byteLen, errorCorrectLevel);
  const qr = new QRCodeModel(typeNumber, errorCorrectLevel);
  qr.addData(String(text));
  qr.make();
  const n = qr.getModuleCount();
  const matrix = [];
  for (let r = 0; r < n; r++) {
    const row = new Array(n);
    for (let c = 0; c < n; c++) row[c] = Boolean(qr.isDark(r, c));
    matrix.push(row);
  }
  return matrix;
}

function renderQrUnicode(matrix, quietZone = 2) {
  const n = matrix.length;
  const size = n + quietZone * 2;
  const isDarkAt = (r, c) => {
    const mr = r - quietZone;
    const mc = c - quietZone;
    if (mr < 0 || mr >= n || mc < 0 || mc >= n) return false;
    return matrix[mr][mc];
  };
  const lines = [];
  for (let r = 0; r < size; r += 2) {
    let line = '';
    for (let c = 0; c < size; c++) {
      const top = isDarkAt(r, c);
      const bottom = r + 1 < size ? isDarkAt(r + 1, c) : false;
      if (top && bottom) line += '█';
      else if (top && !bottom) line += '▀';
      else if (!top && bottom) line += '▄';
      else line += ' ';
    }
    lines.push(line);
  }
  return lines.join('\n');
}

// ============================================================================
// Pure Node.js Grayscale PNG Writer (400x400 exact integer module scaling)
// ============================================================================

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC32_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function renderQrPngBuffer(matrix, targetSize = 400, quietZone = 4) {
  const n = matrix.length;
  const totalModules = n + quietZone * 2;
  const scale = Math.max(1, Math.floor(targetSize / totalModules));
  const width = Math.max(targetSize, totalModules * scale);
  const height = width;
  const drawn = totalModules * scale;
  const offset = Math.floor((width - drawn) / 2);

  // 8-bit grayscale PNG: 1 filter byte (0) + width bytes per row
  const stride = 1 + width;
  const raw = Buffer.alloc(stride * height, 0xff);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter type None
  }
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!matrix[r][c]) continue;
      const startY = offset + (r + quietZone) * scale;
      const startX = offset + (c + quietZone) * scale;
      for (let dy = 0; dy < scale; dy++) {
        const rowOff = (startY + dy) * stride + 1 + startX;
        raw.fill(0x00, rowOff, rowOff + scale);
      }
    }
  }

  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // color type: grayscale
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

// ============================================================================
// Security, Redaction & HTTP Helpers
// ============================================================================

function resolveApiBase() {
  const raw = (process.env.SAVAULT_LICENSE_API_BASE || DEFAULT_API_BASE).trim().replace(/\/+$/, '');
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('Invalid SAVAULT_LICENSE_API_BASE URL');
  }
  const host = parsed.hostname.toLowerCase();
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
    throw new Error('SAVAULT_LICENSE_API_BASE must use https:// (http:// is allowed only for localhost/127.0.0.1)');
  }
  return { baseUrl: parsed.toString().replace(/\/+$/, ''), isLocal };
}

function resolveSku(rawSku) {
  const key = String(rawSku || '').trim().toLowerCase();
  const mapped = SKU_MAP[key];
  if (!mapped) {
    throw new Error('Invalid or missing --sku (expected: trial | buyout | upgrade)');
  }
  return { productSku: mapped, shortSku: SKU_SHORT[mapped] };
}

function maskSecret(secret) {
  const s = String(secret || '').trim();
  if (!s) return null;
  if (s.startsWith('CLP-') || s.startsWith('TR7-')) {
    const prefix = s.slice(0, 4);
    const tail = s.length > 8 ? s.slice(-4) : '****';
    return `${prefix}****-${tail}`;
  }
  if (s.startsWith('SVC_')) {
    const tail = s.length > 8 ? s.slice(-4) : '****';
    return `SVC_****${tail}`;
  }
  if (s.length <= 8) return '****';
  return `${s.slice(0, 2)}****${s.slice(-4)}`;
}

function redactText(text, rawSecrets = []) {
  let out = String(text || '');
  for (const secret of rawSecrets) {
    if (!secret) continue;
    const s = String(secret).trim();
    if (s.length >= 4) out = out.split(s).join(maskSecret(s));
  }
  out = out.replace(/\b(?:CLP|TR7)-[A-Za-z0-9_-]{4,}\b/g, (m) => maskSecret(m));
  out = out.replace(/\bSVC_[A-Za-z0-9_-]{4,}\b/g, (m) => maskSecret(m));
  return out;
}

async function httpJson(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HTTP_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {})
      }
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data, rawText: text };
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseArgs(argv) {
  const cmd = argv[0] && !argv[0].startsWith('-') ? argv[0] : null;
  const opts = {};
  for (let i = cmd ? 1 : 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--wait' || arg === '--no-auto-activate' || arg === '--help' || arg === '-h') {
      opts[arg.replace(/^-+/, '')] = true;
    } else if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        opts[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (next === undefined || next.startsWith('--')) {
          opts[key] = true;
        } else {
          opts[key] = next;
          i++;
        }
      }
    }
  }
  return { cmd, opts };
}

function buildFallbackUrl(promoCode) {
  const code = String(promoCode || '').trim();
  if (!code) return FALLBACK_PAGE_BASE;
  return `${FALLBACK_PAGE_BASE}?code=${encodeURIComponent(code)}`;
}

function safeTradeNoForFilename(outTradeNo) {
  const cleaned = String(outTradeNo || '').trim().replace(/[^A-Za-z0-9_-]/g, '');
  if (!cleaned) throw new Error('Invalid out_trade_no from server');
  return cleaned;
}

// ============================================================================
// Subcommand Handlers
// ============================================================================

async function handleQuote(opts) {
  const { baseUrl } = resolveApiBase();
  const { productSku, shortSku } = resolveSku(opts.sku);
  const promo = opts.promo ? String(opts.promo).trim() : '';

  const payload = { product_sku: productSku };
  if (promo) payload.promo_code = promo;

  const res = await httpJson(`${baseUrl}/license/checkout/quote`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });

  if (!res.ok || !res.data || res.data.ok === false) {
    return {
      exitCode: 1,
      body: {
        ok: false,
        sku: shortSku,
        status: res.status,
        error: (res.data && res.data.error) || `HTTP ${res.status}`
      }
    };
  }

  const d = res.data;
  return {
    exitCode: 0,
    body: {
      ok: true,
      sku: shortSku,
      product_sku: d.commercial_sku || d.product_sku || productSku,
      total_fee: d.total_fee,
      original_fee: d.original_fee,
      discount_fen: d.discount_fen ?? Math.max(0, (d.original_fee || 0) - (d.total_fee || 0)),
      promo_applied: Boolean(d.promo_applied),
      promo_code: d.promo_code || null,
      promo_expires_at: d.promo_expires_at || null,
      promo_note: d.promo_note || null
    }
  };
}

async function handleStart(opts) {
  const { baseUrl } = resolveApiBase();
  const { productSku, shortSku } = resolveSku(opts.sku);
  const promo = opts.promo ? String(opts.promo).trim() : '';
  const priorTrial = opts['prior-trial'] ? String(opts['prior-trial']).trim() : '';

  const payload = { product_sku: productSku };
  if (promo) payload.promo_code = promo;
  if (priorTrial) payload.prior_trial_out_trade_no = priorTrial;

  const res = await httpJson(`${baseUrl}/license/wechat/native/order`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });

  if (!res.ok || !res.data || res.data.ok === false || !res.data.code_url || !res.data.out_trade_no) {
    return {
      exitCode: 1,
      body: {
        ok: false,
        sku: shortSku,
        status: res.status,
        error: (res.data && res.data.error) || `Failed to create WeChat Pay order (HTTP ${res.status})`
      }
    };
  }

  const d = res.data;
  const outTradeNo = String(d.out_trade_no).trim();
  const safeId = safeTradeNoForFilename(outTradeNo);
  const matrix = encodeQrMatrix(d.code_url, QRErrorCorrectLevel.M);
  const qrUnicode = renderQrUnicode(matrix, 2);
  const pngBuffer = renderQrPngBuffer(matrix, 400, 4);

  const pngPath = opts['png-out']
    ? path.resolve(String(opts['png-out']))
    : path.join(os.tmpdir(), `savault-pay-${safeId}.png`);
  fs.mkdirSync(path.dirname(pngPath), { recursive: true });
  fs.writeFileSync(pngPath, pngBuffer);

  const effectivePromo = d.promo_code || promo || null;
  const fallbackUrl = buildFallbackUrl(effectivePromo);
  const startResult = {
    ok: true,
    out_trade_no: outTradeNo,
    sku: shortSku,
    product_sku: d.commercial_sku || d.product_sku || productSku,
    total_fee: d.total_fee,
    original_fee: d.original_fee ?? d.total_fee,
    promo_applied: Boolean(d.promo_applied),
    promo_code: d.promo_code || null,
    qr_png_path: pngPath,
    qr_unicode: qrUnicode,
    fallback_url: fallbackUrl,
    next_step: `Show qr_png_path (if image rendering is supported) and/or qr_unicode + fallback_url to the user, then run: node "$SKILL_DIR/scripts/checkout.cjs" wait --out-trade-no ${outTradeNo}`
  };

  if (opts.wait) {
    process.stderr.write(`${qrUnicode}\nQR PNG: ${pngPath}\nFallback: ${fallbackUrl}\nWaiting for payment (${outTradeNo})...\n`);
    return handleWait({
      ...opts,
      'out-trade-no': outTradeNo
    });
  }

  return { exitCode: 0, body: startResult };
}

function runSavaultStdin(savaultScript, args, secretValue, allRawSecrets) {
  const res = spawnSync(process.execPath, [savaultScript, ...args], {
    encoding: 'utf8',
    input: `${secretValue}\n`,
    timeout: 60000,
    windowsHide: true
  });
  if (res.error) {
    return {
      ok: false,
      warning: redactText(`savault ${args.join(' ')} failed to spawn: ${res.error.message}`, allRawSecrets)
    };
  }
  const stdoutTrim = (res.stdout || '').trim();
  const stderrTrim = (res.stderr || '').trim();
  let parsed = null;
  if (stdoutTrim) {
    try { parsed = JSON.parse(stdoutTrim); } catch { parsed = null; }
  }
  const succeeded = res.status === 0 && (!parsed || parsed.ok !== false);
  if (succeeded) return { ok: true, warning: null };
  const detail = (parsed && parsed.error && (parsed.error.message || parsed.error)) || stderrTrim || stdoutTrim || `exit ${res.status}`;
  const safeDetail = redactText(String(detail), allRawSecrets).slice(0, 200);
  return {
    ok: false,
    warning: redactText(`savault ${args.join(' ')} failed: ${safeDetail}`, allRawSecrets)
  };
}

async function handleWait(opts) {
  const { baseUrl, isLocal } = resolveApiBase();
  const outTradeNo = String(opts['out-trade-no'] || '').trim();
  if (!/^WX[A-Za-z0-9_-]{6,40}$/.test(outTradeNo)) {
    return {
      exitCode: 2,
      body: { ok: false, paid: false, error: 'Invalid or missing --out-trade-no (expected WX...)' }
    };
  }

  const timeoutSec = Math.max(1, Number(opts['timeout-sec'] ?? 300) || 300);
  const pollMs = Math.max(100, Number(opts['poll-ms'] ?? 2500) || 2500);
  const autoActivate = !opts['no-auto-activate'];
  const deadline = Date.now() + timeoutSec * 1000;

  let paidData = null;
  while (true) {
    try {
      const res = await httpJson(
        `${baseUrl}/license/wechat/status?out_trade_no=${encodeURIComponent(outTradeNo)}`,
        { method: 'GET' }
      );
      if (res.ok && res.data && res.data.paid === true) {
        paidData = res.data;
        break;
      }
      if (res.status === 400) {
        return {
          exitCode: 1,
          body: {
            ok: false,
            paid: false,
            out_trade_no: outTradeNo,
            status: res.status,
            error: redactText((res.data && res.data.error) || 'Order status rejected (HTTP 400)')
          }
        };
      }
    } catch {
      // Transient network error while polling; retry until timeout.
    }

    if (Date.now() >= deadline) {
      return {
        exitCode: 1,
        body: {
          ok: false,
          paid: false,
          timed_out: true,
          out_trade_no: outTradeNo
        }
      };
    }
    await sleep(Math.min(pollMs, Math.max(50, deadline - Date.now())));
  }

  const licenseCode = String(paidData.license_code || paidData.code || '').trim() || null;
  const serviceCard = String(paidData.service_card || paidData.svc_card || '').trim() || null;
  const allRawSecrets = [licenseCode, serviceCard].filter(Boolean);

  const licenseMasked = maskSecret(licenseCode);
  const cardMasked = maskSecret(serviceCard);
  const warnings = [];
  let activated = false;
  let redeemed = false;

  if (autoActivate) {
    const savaultScript =
      isLocal && process.env.SAVAULT_CHECKOUT_SAVAULT_SCRIPT
        ? path.resolve(process.env.SAVAULT_CHECKOUT_SAVAULT_SCRIPT)
        : path.join(__dirname, 'savault.cjs');

    if (licenseCode) {
      const act = runSavaultStdin(savaultScript, ['license', 'activate', '--stdin'], licenseCode, allRawSecrets);
      activated = act.ok;
      if (act.warning) warnings.push(act.warning);
    } else {
      warnings.push('No license code returned by status endpoint');
    }

    if (serviceCard) {
      const red = runSavaultStdin(savaultScript, ['license', 'redeem', '--stdin'], serviceCard, allRawSecrets);
      redeemed = red.ok;
      if (red.warning) warnings.push(red.warning);
    }
  }

  return {
    exitCode: 0,
    body: {
      ok: true,
      paid: true,
      out_trade_no: outTradeNo,
      activated,
      redeemed,
      license_masked: licenseMasked,
      card_masked: cardMasked,
      warnings
    }
  };
}

async function main() {
  const { cmd, opts } = parseArgs(process.argv.slice(2));
  if (!cmd || opts.help || opts.h) {
    process.stdout.write(
      JSON.stringify({
        ok: false,
        error: 'Usage: checkout.cjs <quote|start|wait> [options]',
        commands: {
          quote: 'checkout.cjs quote --sku trial|buyout|upgrade [--promo CODE]',
          start: 'checkout.cjs start --sku trial|buyout|upgrade [--promo CODE] [--prior-trial WX...] [--png-out PATH] [--wait] [--timeout-sec 300] [--no-auto-activate]',
          wait: 'checkout.cjs wait --out-trade-no WX... [--timeout-sec 300] [--poll-ms 2500] [--no-auto-activate]'
        }
      }) + '\n'
    );
    process.exitCode = opts.help || opts.h ? 0 : 2;
    return;
  }

  let outcome;
  if (cmd === 'quote') outcome = await handleQuote(opts);
  else if (cmd === 'start') outcome = await handleStart(opts);
  else if (cmd === 'wait') outcome = await handleWait(opts);
  else {
    outcome = { exitCode: 2, body: { ok: false, error: `Unknown subcommand: ${cmd}` } };
  }

  process.stdout.write(JSON.stringify(outcome.body) + '\n');
  process.exitCode = outcome.exitCode;
}

if (require.main === module) {
  main().catch((err) => {
    process.stdout.write(
      JSON.stringify({
        ok: false,
        error: redactText(err && err.message ? err.message : String(err))
      }) + '\n'
    );
    process.exitCode = 1;
  });
}

module.exports = {
  encodeQrMatrix,
  renderQrUnicode,
  renderQrPngBuffer,
  maskSecret,
  redactText,
  resolveApiBase,
  resolveSku
};
