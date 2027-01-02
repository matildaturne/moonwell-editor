using Moonwell.GameData;
using MoonwellEditor.Imports;
using MoonwellEditor.Light;
using MoonwellEditor.MapScript;
using MoonwellEditor.TerrainRules;
using War3Net.Build.Common;
using War3Net.Build.Environment;
using War3Net.Build.Extensions;
using War3Net.Build.Widget;
using War3Net.Common.Extensions;

namespace MoonwellEditor.Terrain.Tests;

/// <summary>
/// Maps pieced together from others that are made here, with no more of the game than their tiles: so without the game on the computer too.
/// What its own maps make is in the core's <c>CompositeMapTests</c>.
/// </summary>
public sealed class SmallCompositeMapTests : IDisposable
{
    // The playable area of a blank map: 52 by 52 of its 64 by 64 tiles.
    private static readonly CornerArea Part = new(6, 4, 58, 56);

    private readonly string _folder = Path.Combine(Path.GetTempPath(), "MoonwellEditor.Tests", "maps", Guid.NewGuid().ToString("N"));
    private readonly CompositeMapMaker _maker = new(PartsOf, new Tiles());

    public SmallCompositeMapTests() => Directory.CreateDirectory(_folder);

    public void Dispose() => Directory.Delete(_folder, true);

    [Fact]
    public void Each_piece_has_its_ground_where_it_was_laid_but_for_the_seam()
    {
        const int Blend = 2;
        var (one, other) = (Made("One", "Ldrt", 1), Made("Other", "Lgrs", -1));

        var (ground, at) = Composite(Blend, new MapPiece(one, Part, 0, 0), new MapPiece(other, Part, 52, 0));

        for (var row = 0; row <= 52; row++)
        {
            for (var column = 0; column <= 104; column++)
            {
                if (Math.Abs(column - 52) <= Blend)
                {
                    continue;
                }

                var (tile, height) = column < 52 ? ("Ldrt", HeightOf(column, row)) : ("Lgrs", -HeightOf(column - 52, row));
                var now = at(column, row);
                Assert.Equal((tile, height), (((int)ground.TerrainTypes[now.Texture]).ToRawcode(), now.Height));
            }
        }
    }

    /// <summary>The page lays it out by the same numbers (<c>pieces.test.ts</c>).</summary>
    [Theory]
    [InlineData(0, false, 3, 5)]
    [InlineData(1, false, 47, 3)]
    [InlineData(2, false, 49, 47)]
    [InlineData(3, false, 5, 49)]
    [InlineData(0, true, 49, 5)]
    [InlineData(1, true, 47, 49)]
    public void A_corner_of_a_piece_goes_where_the_page_shows_it(int turns, bool mirrored, int column, int row)
    {
        var (_, at) = Composite(0, new MapPiece(Made("One", "Ldrt", 1), Part, 0, 0, turns, mirrored));

        Assert.Equal(HeightOf(3, 5), at(column, row).Height);
    }

    [Fact]
    public void Replacing_the_ground_repaths_a_cliff_changes_full_reach()
    {
        var path = Path.Combine(_folder, "Whole.w3x");
        File.WriteAllBytes(path, BlankMap.Bytes(lua: false));
        var map = new OpenMap(MapStore.Open(path), PartsOf);
        var state = map.Part<TerrainPart>().State;
        var ground = state.NeedGround();
        using var bytes = new MemoryStream();
        using (var writer = new BinaryWriter(bytes))
        {
            writer.Write(ground.Terrain);
        }

        var after = Read(bytes.ToArray());
        after.TerrainTiles[(20 * ground.Columns) + 20].CliffLevel += 1;

        TerrainEdit? used = null;
        TerrainEdit.Make(state, edit =>
        {
            used = edit;
            edit.SetGround(new Ground(after, ground.Cells, ground.Shadows));
        });

        Assert.Contains((18, 20), used!.Remade);
        Assert.Contains((21, 20), used.Remade);
    }

    [Fact]
    public void Painting_an_unlisted_tile_leaves_cells_two_tiles_away()
    {
        var path = Path.Combine(_folder, "Unlisted.w3x");
        File.WriteAllBytes(path, BlankMap.Bytes(lua: false));
        var map = new OpenMap(MapStore.Open(path), PartsOf);
        var state = map.Part<TerrainPart>().State;
        var ground = state.NeedGround();
        var kept = (20 * Pathing.CellsAcross * ground.CellsAcross) + (21 * Pathing.CellsAcross);
        ground.Cells![kept] = 0x48;

        TerrainEdit? used = null;
        TerrainEdit.Make(state, edit =>
        {
            used = edit;
            var tile = edit.TileOf("Oaby");
            edit.Corner((20 * ground.Columns) + 20).Texture = tile;
        });

        Assert.Contains((20, 20), used!.Remade);
        Assert.DoesNotContain((18, 20), used.Remade);
        Assert.DoesNotContain((21, 20), used.Remade);
        Assert.Equal((byte)0x48, state.NeedGround().Cells![kept]);
    }

    // Each corner's own, in the steps and the range that a file has: from -16, by 1/512.
    private static float HeightOf(int column, int row) => (column / 8f) + (row / 512f);

    private static IReadOnlyList<IMapPart> PartsOf(OpenMap map)
    {
        var files = new Tiles();
        return [new ObjectsPart(map, TestGame.Export), map.Strings, new ImportsPart(map), new TerrainPart(map, files), new LightPart(map, files)];
    }

    // A map whose corners all have other heights, counted from its playable area.
    private string Made(string name, string tile, int sign)
    {
        var path = Path.Combine(_folder, name + ".w3x");
        File.WriteAllBytes(path, BlankMap.Bytes(lua: false));
        var store = MapStore.Open(path);
        var ground = Read(store.Read(MapEnvironment.FileName)!);
        for (var at = 0; at < ground.TerrainTiles.Count; at++)
        {
            var (row, column) = Math.DivRem(at, (int)ground.Width + 1);
            ground.TerrainTiles[at].Height = sign * HeightOf(column - Part.Left, row - Part.Bottom);
            ground.TerrainTiles[at].Texture = ground.TerrainTypes.FindIndex(type => ((int)type).ToRawcode() == tile);
        }

        using var bytes = new MemoryStream();
        using (var writer = new BinaryWriter(bytes))
        {
            writer.Write(ground);
        }

        store.Write([(MapEnvironment.FileName, bytes.ToArray())]);
        return path;
    }

    // The ground that the pieces make, and its corners counted from that of the first piece.
    private (MapEnvironment Ground, Func<int, int, TerrainTile> At) Composite(int blend, params MapPiece[] pieces)
    {
        var laid = _maker.Lay(pieces, doodads: true, blend);
        var path = Path.Combine(_folder, "Made.w3x");
        File.WriteAllBytes(path, BlankMap.Bytes(lua: false));
        var map = new OpenMap(MapStore.Open(path), PartsOf);

        Assert.Empty(_maker.Make(map, laid, Tileset.LordaeronSummer));

        var ground = map.Part<TerrainPart>().State.NeedGround().Terrain;
        return (ground, (column, row) => ground.At(column + laid.Layout.Margins.Left, row + laid.Layout.Margins.Bottom));
    }

    private static MapEnvironment Read(byte[] bytes)
    {
        using var reader = new BinaryReader(new MemoryStream(bytes));
        return reader.ReadMapEnvironment();
    }

    // The tables of the tiles and cliff types that a blank map has, and none of their files.
    private sealed class Tiles : IGameFiles
    {
        public byte[]? File(string path, GraphicsMode mode, string? tileset = null) => null;

        public bool Has(string path, GraphicsMode mode, string? tileset = null) => false;

        public bool IsMaps(string path) => false;

        public IReadOnlyList<string> List(string folder, string extension, GraphicsMode mode) => [];

        public IReadOnlyList<MetaRow>? Table(string path) => path switch
        {
            "TerrainArt/Terrain.slk" => [
                .. Tilesets.Tiles(Tileset.LordaeronSummer).Select(tile => new MetaRow(tile, new Dictionary<string, string> { ["comment"] = tile })),
                new MetaRow("Oaby", new Dictionary<string, string> { ["comment"] = "Oaby", ["walkable"] = "0", ["buildable"] = "0" }),
            ],
            "TerrainArt/CliffTypes.slk" => [new MetaRow("CLdi", new Dictionary<string, string> { ["groundTile"] = "Ldrt" }), new MetaRow("CLgr", new Dictionary<string, string> { ["groundTile"] = "Lgrs" })],
            _ => null,
        };
    }
}
