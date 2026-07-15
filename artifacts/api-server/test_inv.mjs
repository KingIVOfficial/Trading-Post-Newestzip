import { ethers } from "ethers";

const ERC721_ABI = ["function tokenURI(uint256 tokenId) view returns (string)"];
const ERC1155_ABI = ["function uri(uint256 tokenId) view returns (string)"];

const tests = [
  { name: "armor (polygon 721)", rpc: "https://polygon-rpc.com", addr: "0x50051304a13eebf1fa62d22858e8f62fac47d91f", abi: ERC721_ABI, fn: "tokenURI", id: "1016" },
  { name: "weapon (polygon 1155)", rpc: "https://polygon-rpc.com", addr: "0x96fc7d0d7d1b39eeefec13f8fcc351d1bc3bdd51", abi: ERC1155_ABI, fn: "uri", id: "4" },
  { name: "moonbeam_fallen (moonbeam 721)", rpc: "https://rpc.api.moonbeam.network", addr: "0x502042347a577732704b8a16570d808ebbbb58d6", abi: ERC721_ABI, fn: "tokenURI", id: "4473" },
  { name: "booster (moonbeam 1155, known working)", rpc: "https://rpc.api.moonbeam.network", addr: "0xb789d2fdab55cf95cbdc2a1a39d7ff146355e68b", abi: ERC1155_ABI, fn: "uri", id: "1" },
];

for (const t of tests) {
  try {
    const provider = new ethers.JsonRpcProvider(t.rpc);
    const contract = new ethers.Contract(t.addr, t.abi, provider);
    const uri = await contract[t.fn](BigInt(t.id));
    console.log(t.name, "OK ->", uri.slice(0, 120));
  } catch (e) {
    console.log(t.name, "FAILED ->", e.message.slice(0, 200));
  }
}
